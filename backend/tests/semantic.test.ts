import { afterEach, describe, expect, test } from "bun:test";
import { clearCooldownsForTests } from "../src/lib/semantic";
import { EmbeddingError, GEMINI_DIMS, GeminiEmbeddings, providers, sniffImage } from "../src/lib/embeddings";
import { embedSearchImage, embedSearchQuery, fuseRanks } from "../src/lib/semantic";
import { contentHash, embeddableImageUrl, listingDocument } from "../src/jobs/embeddings";

const vec = (dims: number, fill = 0.1) => Array.from({ length: dims }, () => fill);
const realFetch = globalThis.fetch;
const saved = { gq: providers.gemini.query };

afterEach(() => {
  globalThis.fetch = realFetch;
  providers.gemini.query = saved.gq;
  // Tests run in file order; a cooldown set by one test must not leak into the next.
  clearCooldownsForTests();
});

describe("rank fusion", () => {
  test("items found by several lists beat items found by one", () => {
    expect(fuseRanks([{ ids: ["a", "b", "c"] }, { ids: ["c", "d"] }])[0]).toBe("c");
  });
  test("pinned ids (exact part-number hits) stay first even if semantic lists disagree", () => {
    const out = fuseRanks([{ ids: ["x", "pn"] }, { ids: ["x", "y"] }, { ids: ["x"] }], { pinned: ["pn"] });
    expect(out).toEqual(["pn", "x", "y"]);
  });
  test("weights scale a list's influence; no duplicates", () => {
    const out = fuseRanks([{ ids: ["a"] }, { ids: ["b"], weight: 0.5 }]);
    expect(out).toEqual(["a", "b"]);
    expect(new Set(fuseRanks([{ ids: ["a", "b"] }, { ids: ["b", "a"] }])).size).toBe(2);
  });
});

describe("listing documents", () => {
  const base = { title: "Deep groove ball bearing", rawPartNumber: "6205-2RS", brand: "SKF", category: "Bearings", description: "Sealed, for pump motors" };
  test("include part number, brand, category; Gemini gets its title/text prefix", () => {
    expect(listingDocument(base)).toBe("title: Deep groove ball bearing | text: Part number: 6205-2RS. Brand: SKF. Category: Bearings. Sealed, for pump motors");
  });
  test("hash changes with content, not with stock or price (they aren't embedded)", () => {
    expect(contentHash(listingDocument(base))).toBe(contentHash(listingDocument({ ...base })));
    expect(contentHash(listingDocument(base))).not.toBe(contentHash(listingDocument({ ...base, description: "Open type" })));
  });
});

describe("images", () => {
  test("sniffs JPEG and PNG from bytes; rejects others", () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
    expect(sniffImage(new TextEncoder().encode("RIFF....WEBP"))).toBeNull();
  });
  test("non-ImageKit URLs are fetched unchanged", () => {
    expect(embeddableImageUrl("https://upload.wikimedia.org/a.jpg")).toBe("https://upload.wikimedia.org/a.jpg");
  });
});

describe("Gemini client", () => {
  test("sends one request per input with 768 dims and the query prefix; parses vectors", async () => {
    let sent: any;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent = { url, headers: init.headers, body: JSON.parse(init.body as string) };
      return Response.json({ embeddings: [{ values: vec(GEMINI_DIMS) }] });
    }) as typeof fetch;
    const g = new GeminiEmbeddings({ apiKey: "k", maxRetries: 0 });
    const v = await g.embedQuery("bearing for water pump");
    expect(v).toHaveLength(GEMINI_DIMS);
    expect(sent.url).toEndWith("/models/gemini-embedding-2:batchEmbedContents");
    expect(sent.headers["x-goog-api-key"]).toBe("k");
    expect(sent.body.requests[0]).toEqual({
      model: "models/gemini-embedding-2",
      content: { parts: [{ text: "task: search result | query: bearing for water pump" }] },
      outputDimensionality: GEMINI_DIMS,
    });
  });
  test("images go as inline base64 parts, never merged into one embedding", async () => {
    let body: any;
    globalThis.fetch = (async (_: string, init: RequestInit) => {
      body = JSON.parse(init.body as string);
      return Response.json({ embeddings: body.requests.map(() => ({ values: vec(GEMINI_DIMS) })) });
    }) as typeof fetch;
    const g = new GeminiEmbeddings({ apiKey: "k", maxRetries: 0 });
    const img = { mimeType: "image/jpeg" as const, data: new Uint8Array([0xff, 0xd8, 0xff]) };
    expect(await g.embedImages([img, img])).toHaveLength(2);
    expect(body.requests).toHaveLength(2);
    expect(body.requests[0].content.parts[0]).toEqual({ inline_data: { mime_type: "image/jpeg", data: "/9j/" } });
  });
  test("wrong vector size and HTTP errors throw EmbeddingError with retryability", async () => {
    const g = new GeminiEmbeddings({ apiKey: "k", maxRetries: 0 });
    globalThis.fetch = (async () => Response.json({ embeddings: [{ values: vec(3072) }] })) as unknown as typeof fetch;
    await expect(g.embedQuery("x")).rejects.toBeInstanceOf(EmbeddingError);
    globalThis.fetch = (async () => new Response("quota", { status: 429 })) as unknown as typeof fetch;
    const e429 = await g.embedQuery("x").catch((e) => e);
    expect(e429.status).toBe(429);
    expect(e429.retryable).toBe(true);
    expect(new EmbeddingError("bad", "gemini", 400).retryable).toBe(false);
    // Billing/auth failures are about the account, never a specific listing.
    for (const s of [401, 402, 403]) expect(new EmbeddingError("acct", "gemini", s).providerWide).toBe(true);
    expect(new EmbeddingError("bad input", "gemini", 400).providerWide).toBe(false);
  });
});

describe("query fallback", () => {
  const fake = (fn: () => Promise<number[]>) => ({ embedQuery: fn, embedImages: async () => [await fn()] }) as any;

  test("a retryable failure is tried once more, then keyword-only and cooldown", async () => {
    let calls = 0;
    providers.gemini.query = fake(async () => {
      calls++;
      throw new EmbeddingError("rate limited", "gemini", 429);
    });
    const out = await embedSearchQuery("hydraulic filter retry test");
    expect(out).toBeNull();
    expect(calls).toBe(2); // retried once before giving up
    // Cooldown: a following search does not call Gemini again.
    await embedSearchQuery("hydraulic filter retry test two");
    expect(calls).toBe(2);
  });

  test("a non-retryable failure (bad input) gives up without a retry", async () => {
    let calls = 0;
    providers.gemini.query = fake(async () => {
      calls++;
      throw new EmbeddingError("bad input", "gemini", 400);
    });
    expect(await embedSearchQuery("hydraulic filter nonretry test")).toBeNull();
    expect(calls).toBe(1);
  });

  test("no API key → null (keyword-only search)", async () => {
    providers.gemini.query = null;
    expect(await embedSearchQuery("nothing works query")).toBeNull();
  });

  test("photo search has no fallback: 503 PHOTO_SEARCH_UNAVAILABLE", async () => {
    providers.gemini.query = null;
    const err = await embedSearchImage({ mimeType: "image/jpeg", data: new Uint8Array([0xff, 0xd8, 0xff]) }).catch((e) => e);
    expect(err.status).toBe(503);
    expect(err.code).toBe("PHOTO_SEARCH_UNAVAILABLE");
  });
});
