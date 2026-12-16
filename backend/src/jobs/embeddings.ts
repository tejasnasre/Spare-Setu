/**
 * Background indexer for semantic search (docs/search.md). Runs on the jobs tick and from
 * `bun run db:embed` (backfill).
 *
 * - Listing text: embedded with every configured provider. A content hash skips re-embedding when
 *   only stock or price changed (those bump `updated_at` constantly).
 * - Listing photos: embedded with Gemini only (Mistral has no image model).
 *
 * Provider-wide failures (network, 429, 5xx) stop the run and are retried next tick without
 * penalising rows. A provider rejecting one specific input backs that row off exponentially.
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { brand, inventoryItem, inventoryMedia, listingEmbedding, listingImageEmbedding, mediaAsset, partCategory } from "../db/schema";
import { EmbeddingError, GEMINI_MODEL, MISTRAL_MODEL, geminiDocumentText, providers, sniffImage, type ImageInput, type Provider } from "../lib/embeddings";
import { env } from "../config/env";
import { log } from "../lib/logger";

const MAX_ATTEMPTS = 4;
const MAX_IMAGE_BYTES = 5_000_000;

type ListingSource = {
  title: string;
  rawPartNumber: string | null;
  brand: string | null;
  category: string | null;
  description: string | null;
};

/** What we embed for a listing. Shared by both providers; Gemini also gets its title/text prefix. */
export function listingDocument(l: ListingSource) {
  const body = [
    l.rawPartNumber && `Part number: ${l.rawPartNumber}`,
    l.brand && `Brand: ${l.brand}`,
    l.category && `Category: ${l.category}`,
    l.description?.trim().slice(0, 2000),
  ]
    .filter(Boolean)
    .join(". ");
  const plain = body ? `${l.title}. ${body}` : l.title;
  return { gemini: geminiDocumentText(l.title, body || l.title), mistral: plain };
}

/** Includes the model names, so switching a model re-embeds everything. */
export function contentHash(doc: { gemini: string; mistral: string }) {
  return new Bun.CryptoHasher("sha1").update(`${GEMINI_MODEL}\n${MISTRAL_MODEL}\n${doc.gemini}\n${doc.mistral}`).digest("hex");
}

const backoff = (attempts: number) => new Date(Date.now() + 10 * 60_000 * 2 ** Math.min(attempts, 6));

/** Embed `docs` with one provider; rows the provider rejects individually come back as errors. */
async function embedTexts(provider: Provider, docs: string[]): Promise<{ vectors: (number[] | null)[]; fatal: EmbeddingError | null }> {
  const client = providers[provider].index!;
  try {
    return { vectors: await client.embedDocuments(docs), fatal: null };
  } catch (e) {
    const err = e instanceof EmbeddingError ? e : new EmbeddingError(String(e), provider, null);
    if (err.providerWide || docs.length === 1) return { vectors: docs.map(() => null), fatal: err.providerWide ? err : null };
    // A 4xx for the batch: find the input(s) it dislikes instead of failing all of them forever.
    const vectors: (number[] | null)[] = [];
    for (const d of docs) {
      try {
        vectors.push((await client.embedDocuments([d]))[0]!);
      } catch (inner) {
        if (inner instanceof EmbeddingError && inner.providerWide) return { vectors: [...vectors, ...docs.slice(vectors.length).map(() => null)], fatal: inner };
        vectors.push(null);
      }
    }
    return { vectors, fatal: null };
  }
}

export async function indexListingText(limit = 50) {
  const active = (["gemini", "mistral"] as const).filter((p) => providers[p].index);
  if (!active.length) return { embedded: 0, unchanged: 0, failed: 0 };

  const needsProvider = active.map((p) => sql`${p === "gemini" ? listingEmbedding.gemini : listingEmbedding.mistral} is null`);
  const rows = await db
    .select({
      id: inventoryItem.id,
      title: inventoryItem.title,
      rawPartNumber: inventoryItem.rawPartNumber,
      description: inventoryItem.description,
      brand: sql<string | null>`coalesce(${brand.name}, ${inventoryItem.brandText})`,
      category: partCategory.name,
      hash: listingEmbedding.contentHash,
      hasGemini: sql<boolean>`${listingEmbedding.gemini} is not null`,
      hasMistral: sql<boolean>`${listingEmbedding.mistral} is not null`,
      attempts: listingEmbedding.attempts,
    })
    .from(inventoryItem)
    .leftJoin(brand, eq(brand.id, inventoryItem.brandId))
    .leftJoin(partCategory, eq(partCategory.id, inventoryItem.categoryId))
    .leftJoin(listingEmbedding, eq(listingEmbedding.inventoryItemId, inventoryItem.id))
    .where(
      and(
        eq(inventoryItem.status, "active"),
        sql`(${listingEmbedding.retryAt} is null or ${listingEmbedding.retryAt} <= now())`,
        sql`(${listingEmbedding.inventoryItemId} is null or ${listingEmbedding.updatedAt} < ${inventoryItem.updatedAt} or ${sql.join(needsProvider, sql` or `)})`,
      ),
    )
    .orderBy(sql`${inventoryItem.updatedAt} desc`)
    .limit(limit);
  if (!rows.length) return { embedded: 0, unchanged: 0, failed: 0 };

  const work = rows.map((r) => {
    const doc = listingDocument(r);
    const hash = contentHash(doc);
    const changed = r.hash !== hash;
    return {
      ...r,
      doc,
      hash,
      changed,
      need: { gemini: active.includes("gemini") && (changed || !r.hasGemini), mistral: active.includes("mistral") && (changed || !r.hasMistral) },
      out: {} as Partial<Record<Provider, number[] | null>>,
      rejected: false,
    };
  });

  const fatal: Partial<Record<Provider, string>> = {};
  for (const provider of active) {
    const todo = work.filter((w) => w.need[provider]);
    if (!todo.length) continue;
    const { vectors, fatal: err } = await embedTexts(provider, todo.map((w) => w.doc[provider]));
    if (err) fatal[provider] = err.message;
    todo.forEach((w, i) => {
      const v = vectors[i];
      if (v) w.out[provider] = v;
      else if (!err) w.rejected = true; // the provider refused this specific input
      if (!v && w.changed) w.out[provider] = null; // the old vector describes old text; drop it so it's retried
    });
  }

  let embedded = 0;
  let unchanged = 0;
  let failed = 0;
  for (const w of work) {
    const got = Object.values(w.out).filter(Boolean).length;
    if (got) embedded++;
    else if (!w.need.gemini && !w.need.mistral) unchanged++;
    if (w.rejected) failed++;
    const attempts = w.rejected ? (w.attempts ?? 0) + 1 : 0;
    const values = {
      contentHash: w.hash,
      gemini: w.out.gemini,
      mistral: w.out.mistral,
      attempts,
      retryAt: w.rejected ? backoff(attempts) : null,
      updatedAt: new Date(),
    };
    await db
      .insert(listingEmbedding)
      .values({ inventoryItemId: w.id, ...values })
      .onConflictDoUpdate({ target: listingEmbedding.inventoryItemId, set: values });
  }
  if (Object.keys(fatal).length) log.warn("embed.text_provider_failed", fatal);
  return { embedded, unchanged, failed };
}

// ------------------------------------------------------------------ photos
/** ImageKit resizes and converts on the fly; other hosts (seed data) are fetched as they are. */
export function embeddableImageUrl(url: string) {
  const ik = env.imagekit.urlEndpoint.replace(/\/$/, "");
  if (!ik || !url.startsWith(ik + "/")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}tr=w-768,h-768,c-at_max,f-jpg,q-80`;
}

async function fetchImage(url: string): Promise<ImageInput> {
  const res = await fetch(embeddableImageUrl(url), {
    headers: { "user-agent": "SpareSetuIndexer/1.0 (+https://sparesetu.in)" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error(`too large (${bytes.byteLength} bytes)`);
  const mimeType = sniffImage(bytes);
  if (!mimeType) throw new Error("not a JPEG or PNG");
  return { mimeType, data: bytes };
}

export async function indexListingImages(limit = 18) {
  const client = providers.gemini.index;
  if (!client) return { embedded: 0, failed: 0 };

  const rows = await db
    .selectDistinct({ id: mediaAsset.id, url: mediaAsset.url, attempts: listingImageEmbedding.attempts })
    .from(mediaAsset)
    .innerJoin(inventoryMedia, eq(inventoryMedia.mediaId, mediaAsset.id))
    .innerJoin(inventoryItem, and(eq(inventoryItem.id, inventoryMedia.inventoryItemId), eq(inventoryItem.status, "active")))
    .leftJoin(listingImageEmbedding, eq(listingImageEmbedding.mediaId, mediaAsset.id))
    .where(
      and(
        eq(mediaAsset.isPrivate, false),
        sql`(${listingImageEmbedding.mediaId} is null or (${listingImageEmbedding.gemini} is null and ${listingImageEmbedding.attempts} < ${MAX_ATTEMPTS} and (${listingImageEmbedding.retryAt} is null or ${listingImageEmbedding.retryAt} <= now())))`,
      ),
    )
    .limit(limit);
  if (!rows.length) return { embedded: 0, failed: 0 };

  const fail = async (row: (typeof rows)[number], error: string) => {
    const attempts = (row.attempts ?? 0) + 1;
    const values = { gemini: null, error: error.slice(0, 300), attempts, retryAt: backoff(attempts), updatedAt: new Date() };
    await db.insert(listingImageEmbedding).values({ mediaId: row.id, ...values }).onConflictDoUpdate({ target: listingImageEmbedding.mediaId, set: values });
  };

  // Download first (3 at a time); a broken URL only affects its own row.
  const fetched: { row: (typeof rows)[number]; image: ImageInput }[] = [];
  let failed = 0;
  for (let i = 0; i < rows.length; i += 3) {
    await Promise.all(
      rows.slice(i, i + 3).map(async (row) => {
        try {
          fetched.push({ row, image: await fetchImage(row.url) });
        } catch (e) {
          failed++;
          await fail(row, `fetch: ${String(e)}`);
        }
      }),
    );
  }

  let embedded = 0;
  for (let i = 0; i < fetched.length; i += 6) {
    const chunk = fetched.slice(i, i + 6);
    let vectors: (number[] | null)[];
    try {
      vectors = await client.embedImages(chunk.map((c) => c.image));
    } catch (e) {
      const err = e instanceof EmbeddingError ? e : new EmbeddingError(String(e), "gemini", null);
      if (err.providerWide) {
        log.warn("embed.image_provider_failed", { err: err.message.slice(0, 300) });
        break; // try again next tick; don't count against the images
      }
      vectors = [];
      for (const c of chunk) vectors.push(await client.embedImages([c.image]).then((v) => v[0]!, () => null));
    }
    for (const [j, c] of chunk.entries()) {
      const v = vectors[j];
      if (!v) {
        failed++;
        await fail(c.row, "gemini rejected the image");
        continue;
      }
      embedded++;
      const values = { gemini: v, error: null, attempts: 0, retryAt: null, updatedAt: new Date() };
      await db.insert(listingImageEmbedding).values({ mediaId: c.row.id, ...values }).onConflictDoUpdate({ target: listingImageEmbedding.mediaId, set: values });
    }
  }
  return { embedded, failed };
}

/** One indexing pass. Never throws: a provider outage must not stop the other jobs. */
export async function indexEmbeddings() {
  try {
    const text = await indexListingText();
    const images = await indexListingImages();
    if (text.embedded || text.failed || images.embedded || images.failed) log.info("embed.indexed", { text, images });
    return { text, images };
  } catch (e) {
    log.error("embed.index_failed", { err: String(e) });
    return null;
  }
}
