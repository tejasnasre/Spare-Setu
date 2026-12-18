/**
 * AI endpoints (server-side Gemini only — the key never reaches the app).
 *  - POST /v1/ai/request-draft    photo + voice note → editable request fields (V2)
 *  - POST /v1/ai/inventory-parse  OCR register lines → stock rows (V3)
 */
import { Elysia, t } from "elysia";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { mediaAsset } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { signedUrl } from "../lib/imagekit";
import { extractInventoryRows, extractRequestDraft, aiUnavailable, type AiFile } from "../lib/ai";
import { unprocessable } from "../lib/errors";
import { log } from "../lib/logger";
import { Id } from "./_shared";

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const AUDIO_MIMES = new Set(["audio/mp4", "audio/x-m4a", "audio/m4a", "audio/aac", "audio/mpeg", "audio/3gpp", "audio/webm", "audio/wav", "audio/x-wav", "audio/ogg"]);
const MAX_IMAGE_BYTES = 8e6;
const MAX_AUDIO_BYTES = 10e6;

async function download(m: typeof mediaAsset.$inferSelect): Promise<AiFile> {
  const url = m.isPrivate ? signedUrl(m.url, 600) : m.url;
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    log.warn("ai.media_download_failed", { mediaId: m.id, err: String(e) });
    throw aiUnavailable();
  }
  if (!res.ok) throw aiUnavailable();
  const bytes = new Uint8Array(await res.arrayBuffer());
  return { mimeType: normalizeMime(m.mimeType ?? ""), data: bytes };
}

function normalizeMime(mime: string) {
  const m = mime.toLowerCase();
  if (m === "audio/x-m4a" || m === "audio/m4a") return "audio/mp4";
  if (m === "audio/x-wav") return "audio/wav";
  return m;
}

export const aiModule = new Elysia({ prefix: "/v1/ai", tags: ["AI"] })
  .use(http)
  .use(context)
  .post(
    "/request-draft",
    async ({ body, biz, user }) => {
      const ids = [body.imageMediaId, body.audioMediaId].filter((v): v is string => Boolean(v));
      if (!ids.length) throw unprocessable("Attach a photo or a voice note first");
      const rows = await db
        .select()
        .from(mediaAsset)
        .where(and(inArray(mediaAsset.id, ids), eq(mediaAsset.organizationId, biz.id)));
      const find = (id: string | undefined, purpose: "request_image" | "request_audio", maxBytes: number, mimes: Set<string>) => {
        if (!id) return null;
        const m = rows.find((r) => r.id === id);
        if (!m || m.purpose !== purpose) throw unprocessable("One or more attachments are invalid");
        const mime = normalizeMime(m.mimeType ?? "");
        if (!mimes.has(mime)) throw unprocessable(`Unsupported file type for AI: ${m.mimeType ?? "unknown"}`);
        if (m.sizeBytes && m.sizeBytes > maxBytes) throw unprocessable("Attachment is too large for AI analysis");
        return m;
      };
      const imageRow = find(body.imageMediaId, "request_image", MAX_IMAGE_BYTES, IMAGE_MIMES);
      const audioRow = find(body.audioMediaId, "request_audio", MAX_AUDIO_BYTES, AUDIO_MIMES);
      if (!imageRow && !audioRow) throw unprocessable("Attach a photo or a voice note first");

      const [image, audio] = await Promise.all([imageRow ? download(imageRow) : null, audioRow ? download(audioRow) : null]);
      const draft = await extractRequestDraft({ image: image ?? undefined, audio: audio ?? undefined });
      log.info("ai.request_draft", { userId: user.id, orgId: biz.id, hasImage: Boolean(image), hasAudio: Boolean(audio), uncertain: draft.uncertain.length });
      return { draft, provider: "gemini" as const };
    },
    {
      business: { can: { request: ["create"] }, allowMissingProfile: true },
      rateLimit: { max: 20, windowSec: 3600, scope: "ai.request_draft" },
      body: t.Object({ imageMediaId: t.Optional(Id), audioMediaId: t.Optional(Id) }),
      detail: { summary: "Snap and Speak: extract an editable request draft from a photo and/or voice note" },
    },
  )
  .post(
    "/inventory-parse",
    async ({ body, biz }) => {
      const items = await extractInventoryRows(body.lines.map((l) => l.text));
      log.info("ai.inventory_parse", { orgId: biz.id, lines: body.lines.length, items: items.length });
      return { items, provider: "gemini" as const };
    },
    {
      business: { can: { inventory: ["create"] } },
      rateLimit: { max: 40, windowSec: 3600, scope: "ai.inventory_parse" },
      body: t.Object({ lines: t.Array(t.Object({ text: t.String({ maxLength: 300 }) }), { minItems: 1, maxItems: 200 }) }),
      detail: { summary: "Extract stock rows (name, part number, brand, quantity, price) from OCR register lines" },
    },
  );
