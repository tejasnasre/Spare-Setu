/**
 * Query side of semantic search (docs/search.md).
 *
 * Text search embeds the query with Gemini, falling back to Mistral when Gemini fails or is cooling
 * down. Each provider is matched only against its own column (vectors from different models are not
 * comparable). Results from keyword search, text vectors and photo vectors are merged with
 * reciprocal rank fusion, so exact part-number hits stay on top while descriptive queries improve.
 */
import { and, cosineDistance, eq, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { brand, businessProfile, inventoryItem, inventoryMedia, listingEmbedding, listingImageEmbedding, organization } from "../db/schema";
import { EmbeddingError, providers, type ImageInput, type Provider } from "./embeddings";
import { AppError } from "./errors";
import { redis } from "./rate-limit";
import { log } from "./logger";

/**
 * Cosine-distance cut-offs (0 = identical, 2 = opposite). Nearest-neighbour search always returns
 * something, so without a cut-off an unrelated query would still "match". Starting values, to be
 * calibrated against real Gemini/Mistral vectors on the seeded catalogue (docs/search.md, Tuning).
 */
export const TUNING = {
  candidates: 200,
  rrfK: 60,
  maxDistance: {
    geminiText: 0.6,
    mistralText: 0.4,
    /** Text query vs listing photo: cross-modal distances run higher than text vs text. */
    geminiTextToImage: 0.75,
    /** Uploaded photo vs listing photo. */
    imageToImage: 0.45,
    /** Uploaded photo vs listing text. */
    imageToText: 0.75,
  },
};

export type QueryVector = { provider: Provider; vector: number[] };

// ------------------------------------------------------------------ query embedding (cache + fallback)
const CACHE_TTL_SEC = 7 * 24 * 3600;
const memo = new Map<string, number[]>();
const MEMO_MAX = 500;
const cooldownUntil: Record<Provider, number> = { gemini: 0, mistral: 0 };

const normalizeQuery = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");
const cacheKey = (provider: Provider, q: string) => `sem:q:v1:${provider}:${new Bun.CryptoHasher("sha1").update(q).digest("hex")}`;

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

/** Back off a failing provider so every search doesn't pay its timeout. Bad keys back off longer. */
function coolDown(provider: Provider, e: unknown) {
  const status = e instanceof EmbeddingError ? e.status : null;
  const ms = status === 401 || status === 403 ? 10 * 60_000 : 60_000;
  cooldownUntil[provider] = Date.now() + ms;
  log.warn("semantic.provider_failed", { provider, status, cooldownSec: ms / 1000, err: String(e).slice(0, 300) });
}

/**
 * Query vector for a text search: Gemini first, then Mistral. Null = no provider available,
 * in which case the caller runs keyword-only search.
 */
export async function embedSearchQuery(raw: string): Promise<QueryVector | null> {
  const q = normalizeQuery(raw);
  for (const provider of ["gemini", "mistral"] as const) {
    const client = providers[provider].query;
    if (!client) continue;
    const key = cacheKey(provider, q);
    const cached = await cacheGet(key);
    if (cached) return { provider, vector: cached };
    if (Date.now() < cooldownUntil[provider]) continue;
    try {
      const vector = await client.embedQuery(q);
      void cacheSet(key, vector);
      return { provider, vector };
    } catch (e) {
      coolDown(provider, e);
    }
  }
  return null;
}

/** Photo search has no fallback: Mistral can't embed images. */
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
  const column = q.provider === "gemini" ? listingEmbedding.gemini : listingEmbedding.mistral;
  const distance = cosineDistance(column, q.vector);
  const rows = await filteredItems({ id: inventoryItem.id })
    .innerJoin(listingEmbedding, eq(listingEmbedding.inventoryItemId, inventoryItem.id))
    .where(and(where, sql`${column} is not null`, sql`${distance} < ${maxDistance}`))
    .orderBy(distance)
    .limit(limit);
  return (rows as { id: string }[]).map((r) => r.id);
}

/** Listing ids ranked by their closest photo to `vector` (a Gemini text or image vector). */
export async function nearestByImage(vector: number[], where: SQL, maxDistance: number, limit = TUNING.candidates): Promise<string[]> {
  const distance = sql<number>`min(${cosineDistance(listingImageEmbedding.gemini, vector)})`;
  const rows = await filteredItems({ id: inventoryItem.id })
    .innerJoin(inventoryMedia, eq(inventoryMedia.inventoryItemId, inventoryItem.id))
    .innerJoin(listingImageEmbedding, eq(listingImageEmbedding.mediaId, inventoryMedia.mediaId))
    .where(and(where, sql`${listingImageEmbedding.gemini} is not null`))
    .groupBy(inventoryItem.id)
    .having(sql`${distance} < ${maxDistance}`)
    .orderBy(distance)
    .limit(limit);
  return (rows as { id: string }[]).map((r) => r.id);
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
