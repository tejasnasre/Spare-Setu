# Search: keyword + semantic (text and photo)

## Who it's for and why

Buyers are maintenance and procurement staff at small factories, often searching while a line is down. They rarely know the exact part number. They describe the part ("bearing for water pump", "motor not cooling"), type in Hindi, Marathi or Hinglish, or just hold a broken part in their hand. Sellers' listings are messy too: short titles, missing descriptions, a photo and little else.

Keyword search (trigram + full text, `browse.ts`) is still the best tool for part numbers like `6205-2RS`. Semantic search covers what it misses:

| Need | How |
|---|---|
| Text → listings | Query vector vs listing **text** vectors |
| Text → photos | Same Gemini query vector vs listing **photo** vectors (text and images share one space), so a listing with a poor title can still be found by its photo |
| Photo → listings | `POST /v1/browse/search/image`: photo vector vs listing photos and listing text |

## Decisions (MVP)

- **Hosted, free-tier APIs; no self-hosted model.** Embedding runs on the provider; we store vectors in our own Postgres.
- **Gemini `gemini-embedding-2` is primary.** Free tier covers text and images, one shared space for both, 100+ languages. We use **768 dims**: Google recommends it, and pgvector's `vector` HNSW index caps at 2000 dims (the default is 3072).
  - It does not take `task_type`; the task goes in a text prefix: queries `task: search result | query: …`, listings `title: … | text: …` (`lib/embeddings.ts`).
  - Free-tier caveat: Google may use free-tier inputs to improve its products. That includes listing text/photos (public anyway) and photos users search with. Paid tier ($0.20/M text tokens, ~$0.00012/image) does not, and keeps the same vectors, so moving to paid needs no re-index.
- **Mistral `mistral-embed` is the text fallback** (1024 dims, text only). Vectors from different models can't be compared, so every listing stores both (`listing_embedding.gemini`, `.mistral`) and a query is matched only against its own provider's column. Photo search has **no fallback** (Mistral has no image model): it returns `503 PHOTO_SEARCH_UNAVAILABLE` and the app points to text search.
- **LangChain** provides the `Embeddings` interface and retry/backoff (`AsyncCaller`). Mistral uses `@langchain/mistralai`. Gemini is our own `Embeddings` subclass because `@langchain/google-genai` is text-only and returns empty vectors for failed batches instead of throwing, which would hide outages from the fallback.
- **pgvector in the existing Postgres** (Neon supports it; locally `pgvector/pgvector:pg17`). Filters (live stock, category, seller type, price) stay in the same SQL as the vector match.

## How a text search runs (`lib/semantic.ts`, `modules/browse.ts`)

1. Embed the query: Gemini → Mistral → none. Query vectors are cached (Redis 7 days + in-process). A failing provider cools down (60 s; 10 min for 401/403) so searches don't each wait for its timeout.
2. Three candidate lists, all with the same filters: keyword (as before), nearest listing texts, nearest listing photos (Gemini only).
3. Reciprocal rank fusion (`fuseRanks`, k = 60, photo list weight 0.7). Exact part-number matches are pinned first.
4. `sort=relevance` pages the fused order; other sorts reorder the matched set.
5. No provider available → the original keyword-only query, unchanged. Response field `semantic` says which provider served it (`gemini`, `mistral`, `null`).

Nearest-neighbour search always returns *something*, so each list has a cosine-distance cut-off (`TUNING.maxDistance`). Cross-modal distances (text vs photo) run higher than text vs text, so they get their own limits.

## Indexing (`jobs/embeddings.ts`)

Runs on the 60 s jobs tick (≤ 50 listings, ≤ 18 photos per tick) and via `bun run db:embed` (backfill; `prod:embed` for production).

- **What is embedded:** title, part number, brand, category, description (≤ 2000 chars). Not price or stock: those change constantly, and a content hash skips re-embedding when only they changed.
- **Photos:** public `part_image` media of active listings. ImageKit URLs are fetched resized to 768 px JPEG (`tr=w-768,h-768,c-at_max,f-jpg`). Other hosts are fetched as is and must be JPEG/PNG ≤ 5 MB. Six images per Gemini request, one vector each.
- **Failures:** provider-wide errors (network, 429, 5xx) stop the pass and are retried next tick without penalising rows; if a listing's text changed meanwhile, the stale vector is dropped so it's re-embedded. An input a provider rejects (4xx) is isolated and backs off exponentially (`attempts`, `retry_at`); photos give up after 4 attempts. Indexing never throws into the jobs tick.

## Operating it

- Keys: `GEMINI_API_KEY`, `MISTRAL_API_KEY` in `backend/.env` / `.env.prod`. Either alone works; with neither, search is keyword-only.
- Migration `0005_semantic_search` enables the `vector` extension. Run `bun run db:migrate`, then `bun run db:embed`.
- Logs: `embed.indexed`, `embed.text_provider_failed`, `embed.image_provider_failed`, `semantic.provider_failed`.
- Free-tier rate limits are not published. Backfill sleeps 1 s between rounds; on 429 the tick simply retries later.

## Tuning

`TUNING` in `lib/semantic.ts`. Re-check the cut-offs after changing model or dimensions: run the queries below against the seeded catalogue and look at the distance of the last relevant hit and the first irrelevant one.

- "bearing for water pump", "6205" (must stay PN-first), "solenoid valve", "proximity sensor"
- Hindi/Marathi: "पानी पंप का बेयरिंग", "मोटर गरम होत आहे"
- A phone photo of a bearing, a valve, a filter

`search_log` (zero-result queries) shows where search still fails.

## Not yet

- Requests → suppliers matching (`lib/matching.ts`) still uses keyword matching; it could use the same vectors.
- Per-item photo distance uses `min()` over a group, which can't use the HNSW index. Fine at MVP catalogue size; revisit at ~100k photos.
