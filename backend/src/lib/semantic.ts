/**
 * Query side of semantic search (docs/search.md).
 *
 * Text search embeds the query with Gemini and matches against listings' Gemini text vectors;
 * photo search matches against their photo vectors (same model, one vector space). Results from
 * keyword search, text vectors and photo vectors are merged with reciprocal rank fusion, so exact
 * part-number hits stay on top while descriptive queries improve.
 */
import { and, cosineDistance, eq, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { brand, businessProfile, inventoryItem, inventoryMedia, listingEmbedding, listingImageEmbedding, organization } from "../db/schema";
import { EmbeddingError, GEMINI_DIMS, GEMINI_MODEL, providers, type ImageInput, type Provider } from "./embeddings";
import { AppError } from "./errors";
import { redis } from "./rate-limit";
import { log } from "./logger";

/**
 * Cosine-distance cut-offs (0 = identical, 2 = opposite). Nearest-neighbour search always returns
 * something, so without a cut-off an unrelated query would still "match". Gemini values were
 * calibrated on the seeded catalogue on 2026-12-16 (measurements in docs/search.md, Tuning).
 */
export const TUNING = {
  candidates: 200,
  rrfK: 60,
  maxDistance: {
    /** Relevant 0.20–0.37 (incl. Hindi/Marathi); "pizza" starts at 0.380, "cotton saree" at 0.409. */
    geminiText: 0.37,
    /** Text query vs listing photo. Relevant ≤ 0.385; wrong category from 0.394. */
    geminiTextToImage: 0.39,
    /** Uploaded photo vs listing photo. Compressed range: a cat lands at 0.329 from bearings. */
    imageToImage: 0.32,
    /** Uploaded photo vs listing text. Right part ~0.40; unrelated photos ≥ 0.46. */
    imageToText: 0.42,
  },
  /**
   * Photo vs photo also keeps only results within this distance of the best one: a real match
   * stands out (solenoid 0.264, next 0.294), an unrelated photo gets a flat list (cat: 0.329–0.337).
   */
  imageMargin: 0.03,
};

export type QueryVector = { provider: Provider; vector: number[] };

// ------------------------------------------------------------------ query embedding (cache + fallback)
const CACHE_TTL_SEC = 7 * 24 * 3600;
const memo = new Map<string, number[]>();
const MEMO_MAX = 500;
const cooldownUntil: Record<Provider, number> = { gemini: 0 };

const normalizeQuery = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");
/** Model and size are part of the key, so changing either can never serve an old vector. */
const MODEL_TAG: Record<Provider, string> = { gemini: `${GEMINI_MODEL}-${GEMINI_DIMS}` };
const cacheKey = (provider: Provider, q: string) => `sem:q:${MODEL_TAG[provider]}:${new Bun.CryptoHasher("sha1").update(q).digest("hex")}`;

async function cacheGet(key: string): Promise<number[] | null> {
  const hit = memo.get(key);
  if (hit) return hit;
  if (!redis?.connected) return null;
  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as number[];
    remember(key, v);
    return v;
  } catch {
    return null;
  }
}

function remember(key: string, v: number[]) {
  if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value!);
  memo.set(key, v);
}

async function cacheSet(key: string, v: number[]) {
  remember(key, v);
  if (!redis?.connected) return;
  await redis.send("SET", [key, JSON.stringify(v), "EX", String(CACHE_TTL_SEC)]).catch(() => undefined);
}

/** Test hook: clear the cooldown state between tests. */
export const clearCooldownsForTests = () => {
  for (const p of Object.keys(cooldownUntil) as Provider[]) cooldownUntil[p] = 0;
};

/** Back off a failing provider so every search doesn't pay its timeout. Bad keys back off longer. */
function coolDown(provider: Provider, e: unknown) {
  const status = e instanceof EmbeddingError ? e.status : null;
  const ms = e instanceof EmbeddingError && e.accountProblem ? 10 * 60_000 : 60_000;
  cooldownUntil[provider] = Date.now() + ms;
  log.warn("semantic.provider_failed", { provider, status, cooldownSec: ms / 1000, err: String(e).slice(0, 300) });
}

/**
 * Query vector for a text search: cached when we have it, else embedded with Gemini. A retryable
 * failure (429 rate limit, 5xx, timeout) is tried once more after a short pause before falling
 * back to keyword search. Null = keyword-only search.
 */
export async function embedSearchQuery(raw: string): Promise<QueryVector | null> {
  const q = normalizeQuery(raw);
  const client = providers.gemini.query;
  if (!client) return null;
  const key = cacheKey("gemini", q);
  const cached = await cacheGet(key);
  if (cached) return { provider: "gemini", vector: cached };
  if (Date.now() < cooldownUntil.gemini) return null;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) {
      // Only a transient failure reaches a second attempt; wait a beat, don't double the rate limit.
      await new Promise((r) => setTimeout(r, 400));
    }
    try {
      const vector = await client.embedQuery(q);
      void cacheSet(key, vector);
      return { provider: "gemini", vector };
    } catch (e) {
      const err = e instanceof EmbeddingError ? e : new EmbeddingError(String(e), "gemini", null);
      if (!err.retryable) break; // account/network-wide problem: cooldown handles it, no point retrying
    }
  }
  coolDown("gemini", new EmbeddingError("gemini query embedding failed", "gemini", null));
  return null;
}

/** Photo search embeds the uploaded image with Gemini; 503 when Gemini is unavailable. */
export async function embedSearchImage(image: ImageInput): Promise<number[]> {
  const client = providers.gemini.query;
  if (!client || Date.now() < cooldownUntil.gemini) {
    throw new AppError(503, "PHOTO_SEARCH_UNAVAILABLE", "Photo search is unavailable right now. Try searching by text.");
  }
  try {
    const [v] = await client.embedImages([image]);
    return v!;
  } catch (e) {
    coolDown("gemini", e);
    throw new AppError(503, "PHOTO_SEARCH_UNAVAILABLE", "Photo search is unavailable right now. Try searching by text.");
  }
}

// ------------------------------------------------------------------ candidate queries
/** Same joins as the listing query, so the caller's filters (seller type, verified, ...) apply. */
const filteredItems = <T extends Record<string, unknown>>(fields: T) =>
  db
    .select(fields as never)
    .from(inventoryItem)
    .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
    .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
    .leftJoin(brand, eq(brand.id, inventoryItem.brandId));

/** Listing ids ranked by distance between `vector` and the listing's text embedding. */
export async function nearestByText(q: QueryVector, where: SQL, maxDistance: number, limit = TUNING.candidates): Promise<string[]> {
  const column = listingEmbedding.gemini;
  const distance = cosineDistance(column, q.vector);
  const rows = await filteredItems({ id: inventoryItem.id })
    .innerJoin(listingEmbedding, eq(listingEmbedding.inventoryItemId, inventoryItem.id))
    .where(and(where, sql`${column} is not null`, sql`${distance} < ${maxDistance}`))
    .orderBy(distance)
    .limit(limit);
  return (rows as { id: string }[]).map((r) => r.id);
}

/**
 * Listing ids ranked by their closest photo to `vector` (a Gemini text or image vector).
 * `margin`: also drop results further than this from the best one (see TUNING.imageMargin).
 */
export async function nearestByImage(
  vector: number[],
  where: SQL,
  maxDistance: number,
  opts: { limit?: number; margin?: number } = {},
): Promise<string[]> {
  const distance = sql<number>`min(${cosineDistance(listingImageEmbedding.gemini, vector)})`;
  const rows = (await filteredItems({ id: inventoryItem.id, distance })
    .innerJoin(inventoryMedia, eq(inventoryMedia.inventoryItemId, inventoryItem.id))
    .innerJoin(listingImageEmbedding, eq(listingImageEmbedding.mediaId, inventoryMedia.mediaId))
    .where(and(where, sql`${listingImageEmbedding.gemini} is not null`))
    .groupBy(inventoryItem.id)
    .having(sql`${distance} < ${maxDistance}`)
    .orderBy(distance)
    .limit(opts.limit ?? TUNING.candidates)) as { id: string; distance: number }[];
  const best = rows[0]?.distance;
  const kept = opts.margin === undefined || best === undefined ? rows : rows.filter((r) => Number(r.distance) <= Number(best) + opts.margin!);
  return kept.map((r) => r.id);
}

/** Load listing rows for `ids` and return them in the order of `ids`. */
export async function inOrder<T extends { id: string }>(ids: string[], load: (ids: string[]) => Promise<T[]>): Promise<T[]> {
  if (!ids.length) return [];
  const byId = new Map((await load(ids)).map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is T => !!r);
}

// ------------------------------------------------------------------ fusion
/**
 * Reciprocal rank fusion: score(id) = Σ weight / (k + rank). Robust to the lists having
 * incomparable scores (trigram similarity vs cosine distance). `pinned` ids go first, in order.
 */
export function fuseRanks(lists: { ids: string[]; weight?: number }[], opts: { k?: number; pinned?: string[] } = {}): string[] {
  const k = opts.k ?? TUNING.rrfK;
  const score = new Map<string, number>();
  for (const { ids, weight = 1 } of lists) {
    ids.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + weight / (k + i + 1)));
  }
  const pinned = [...new Set(opts.pinned ?? [])];
  const pinnedSet = new Set(pinned);
  const rest = [...score.entries()].filter(([id]) => !pinnedSet.has(id)).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  return [...pinned, ...rest];
}
