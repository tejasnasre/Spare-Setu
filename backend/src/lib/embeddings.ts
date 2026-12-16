/**
 * Embedding providers for semantic search (docs/search.md).
 *
 * - Gemini (`gemini-embedding-2`, 768 dims): text AND images in one vector space, so a text query
 *   can match listing photos and a photo can match listing text. Primary provider.
 * - Mistral (`mistral-embed`, 1024 dims): text only. Fallback for text search when Gemini fails.
 *
 * Both implement LangChain's `Embeddings` interface. Gemini is our own class because LangChain's
 * Gemini embeddings are text-only and return empty vectors for failed batches instead of throwing,
 * which would hide failures from the fallback.
 */
import { Embeddings, type EmbeddingsParams } from "@langchain/core/embeddings";
import { MistralAIEmbeddings } from "@langchain/mistralai";
import { env } from "../config/env";

export const GEMINI_MODEL = "gemini-embedding-2";
export const GEMINI_DIMS = 768;
export const MISTRAL_MODEL = "mistral-embed";
export const MISTRAL_DIMS = 1024;

const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}`;
/** Gemini accepts at most 6 images per request. */
const GEMINI_IMAGE_BATCH = 6;
const GEMINI_TEXT_BATCH = 50;

export type Provider = "gemini" | "mistral";
export type ImageInput = { mimeType: "image/jpeg" | "image/png"; data: Uint8Array };

/**
 * `status` is the HTTP status when there was one. LangChain's retry helper reads it and does not
 * retry 4xx (except 429); `retryable` tells callers whether trying again later can help.
 */
export class EmbeddingError extends Error {
  constructor(
    message: string,
    public provider: Provider,
    public status: number | null,
  ) {
    super(message);
    this.name = "EmbeddingError";
  }
  get retryable() {
    return this.status === null || this.status === 408 || this.status === 429 || this.status >= 500;
  }
  /** Bad key, no billing/plan (402), forbidden: nothing to do with the input, so never blame a row. */
  get accountProblem() {
    return this.status === 401 || this.status === 402 || this.status === 403;
  }
  /** The whole provider is unusable right now (vs. it rejecting one specific input). */
  get providerWide() {
    return this.retryable || this.accountProblem;
  }
}

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

/** Gemini Embedding 2 does not take `task_type`; the task goes in a text prefix instead. */
export const geminiQueryText = (q: string) => `task: search result | query: ${q}`;
export const geminiDocumentText = (title: string, body: string) => `title: ${title || "none"} | text: ${body}`;

function checkVector(v: unknown, dims: number, provider: Provider): number[] {
  if (!Array.isArray(v) || v.length !== dims || typeof v[0] !== "number") {
    throw new EmbeddingError(`Expected a ${dims}-dim vector, got ${Array.isArray(v) ? v.length : typeof v}`, provider, null);
  }
  return v as number[];
}

export class GeminiEmbeddings extends Embeddings {
  private apiKey: string;
  private timeoutMs: number;

  constructor(fields: { apiKey: string; timeoutMs?: number } & EmbeddingsParams) {
    super(fields);
    this.apiKey = fields.apiKey;
    this.timeoutMs = fields.timeoutMs ?? 15_000;
  }

  /** `text` is the raw user query; the retrieval prefix is added here. */
  async embedQuery(text: string): Promise<number[]> {
    const [v] = await this.caller.call(() => this.batch([[{ text: geminiQueryText(text) }]]));
    return v!;
  }

  /** Expects texts already shaped with `geminiDocumentText()`. */
  async embedDocuments(texts: string[]): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += GEMINI_TEXT_BATCH) {
      const chunk = texts.slice(i, i + GEMINI_TEXT_BATCH).map((text) => [{ text }]);
      out.push(...(await this.caller.call(() => this.batch(chunk))));
    }
    return out;
  }

  /** One vector per image, in the same space as text. No task prefix on image input (per Google's guide). */
  async embedImages(images: ImageInput[]): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < images.length; i += GEMINI_IMAGE_BATCH) {
      const chunk = images
        .slice(i, i + GEMINI_IMAGE_BATCH)
        .map((img) => [{ inline_data: { mime_type: img.mimeType, data: Buffer.from(img.data).toString("base64") } }]);
      out.push(...(await this.caller.call(() => this.batch(chunk))));
    }
    return out;
  }

  /** batchEmbedContents: one request (and one vector) per entry, so inputs are never merged. */
  private async batch(inputs: Part[][]): Promise<number[][]> {
    let res: Response;
    try {
      res = await fetch(`${GEMINI_URL}:batchEmbedContents`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify({
          requests: inputs.map((parts) => ({
            model: `models/${GEMINI_MODEL}`,
            content: { parts },
            outputDimensionality: GEMINI_DIMS,
          })),
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      throw new EmbeddingError(`Gemini request failed: ${String(e)}`, "gemini", null);
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      throw new EmbeddingError(`Gemini HTTP ${res.status}: ${detail}`, "gemini", res.status);
    }
    const body = (await res.json()) as { embeddings?: { values?: number[] }[] };
    const list = body.embeddings ?? [];
    if (list.length !== inputs.length) {
      throw new EmbeddingError(`Gemini returned ${list.length} embeddings for ${inputs.length} inputs`, "gemini", null);
    }
    return list.map((e) => checkVector(e.values, GEMINI_DIMS, "gemini"));
  }
}

/** LangChain's Mistral client, with errors normalised to EmbeddingError and vector size checked. */
export class MistralEmbeddings extends Embeddings {
  private inner: MistralAIEmbeddings;
  private timeoutMs: number;

  constructor(fields: { apiKey: string; timeoutMs?: number } & EmbeddingsParams) {
    super(fields);
    this.timeoutMs = fields.timeoutMs ?? 15_000;
    this.inner = new MistralAIEmbeddings({ apiKey: fields.apiKey, model: MISTRAL_MODEL, batchSize: 32, maxRetries: fields.maxRetries });
  }

  async embedQuery(text: string): Promise<number[]> {
    return checkVector(await this.guard(this.inner.embedQuery(text)), MISTRAL_DIMS, "mistral");
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    const vectors = await this.guard(this.inner.embedDocuments(texts));
    return vectors.map((v) => checkVector(v, MISTRAL_DIMS, "mistral"));
  }

  private async guard<T>(p: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        p,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new EmbeddingError("Mistral request timed out", "mistral", null)), this.timeoutMs);
        }),
      ]);
    } catch (e) {
      if (e instanceof EmbeddingError) throw e;
      const status = (e as { statusCode?: number; status?: number })?.statusCode ?? (e as { status?: number })?.status ?? null;
      throw new EmbeddingError(`Mistral: ${String(e)}`.slice(0, 400), "mistral", typeof status === "number" ? status : null);
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Search requests fail fast (no retries, short timeout) so the fallback kicks in quickly;
 * the background indexer retries with backoff.
 */
export const providers = {
  gemini: {
    query: env.embeddings.geminiApiKey ? new GeminiEmbeddings({ apiKey: env.embeddings.geminiApiKey, maxRetries: 0, timeoutMs: 5_000 }) : null,
    index: env.embeddings.geminiApiKey ? new GeminiEmbeddings({ apiKey: env.embeddings.geminiApiKey, maxRetries: 3, timeoutMs: 30_000 }) : null,
  },
  mistral: {
    query: env.embeddings.mistralApiKey ? new MistralEmbeddings({ apiKey: env.embeddings.mistralApiKey, maxRetries: 0, timeoutMs: 5_000 }) : null,
    index: env.embeddings.mistralApiKey ? new MistralEmbeddings({ apiKey: env.embeddings.mistralApiKey, maxRetries: 3, timeoutMs: 30_000 }) : null,
  },
};

export const semanticEnabled = () => Boolean(providers.gemini.query || providers.mistral.query);

/** Gemini takes JPEG and PNG only. Checks the bytes, not the claimed content type. */
export function sniffImage(bytes: Uint8Array): ImageInput["mimeType"] | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  return null;
}
