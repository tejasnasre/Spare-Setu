/**
 * Server-side AI helpers (Gemini generateContent, JSON-schema output).
 *
 * Used by:
 *  - V2 Snap and Speak: photo + voice note → editable request draft
 *  - V3 smart intake: OCR register lines → stock rows
 *  - V4 substitute finder: plain-language explanation of a rule-based match
 *
 * The API key stays on the server. Every failure becomes 503 AI_UNAVAILABLE so
 * the app can fall back to its manual flow instead of hanging.
 */
import { env } from "../config/env";
import { AppError } from "./errors";
import { log } from "./logger";

export type AiFile = { mimeType: string; data: Uint8Array };

export type GeminiOptions = {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export type GeminiPart = { text: string } | { inline: AiFile };

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  promptFeedback?: { blockReason?: string };
};

export function aiUnavailable(message = "AI is unavailable right now. Use the manual form instead.") {
  return new AppError(503, "AI_UNAVAILABLE", message);
}

/**
 * Call Gemini with a system prompt + multimodal parts and return parsed JSON.
 * Tests pass `fetchImpl` and `apiKey` to exercise the path without network access.
 */
export async function geminiJson<T>(input: {
  system: string;
  userText: string;
  files?: AiFile[];
  schema: Record<string, unknown>;
  opts?: GeminiOptions;
}): Promise<T> {
  const apiKey = input.opts?.apiKey ?? env.ai.geminiApiKey;
  if (!apiKey) throw aiUnavailable("AI is not configured on the server.");
  const model = input.opts?.model ?? env.ai.geminiModel;
  const baseUrl = (input.opts?.baseUrl ?? env.ai.geminiBaseUrl).replace(/\/$/, "");
  const timeoutMs = input.opts?.timeoutMs ?? env.ai.timeoutMs;
  const doFetch = input.opts?.fetchImpl ?? fetch;

  const parts: Record<string, unknown>[] = [{ text: input.userText }];
  for (const f of input.files ?? []) {
    parts.push({ inline_data: { mime_type: f.mimeType, data: Buffer.from(f.data).toString("base64") } });
  }

  let res: Response;
  try {
    res = await doFetch(`${baseUrl}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: input.system }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: input.schema,
          temperature: 0.1,
          maxOutputTokens: 4096,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    log.warn("ai.request_failed", { model, err: String(e).slice(0, 300) });
    throw aiUnavailable();
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    log.warn("ai.http_error", { model, status: res.status, detail });
    throw aiUnavailable();
  }
  let body: GeminiResponse;
  try {
    body = (await res.json()) as GeminiResponse;
  } catch {
    throw aiUnavailable();
  }
  if (body.promptFeedback?.blockReason) {
    log.warn("ai.blocked", { reason: body.promptFeedback.blockReason });
    throw aiUnavailable("The input couldn't be analysed. Try a clearer photo or type it manually.");
  }
  const text = (body.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();
  if (!text) throw aiUnavailable();
  try {
    return JSON.parse(text) as T;
  } catch {
    log.warn("ai.bad_json", { model, sample: text.slice(0, 200) });
    throw aiUnavailable();
  }
}

// ------------------------------------------------------------------ V2: request drafting

export const URGENCIES = ["line_down", "urgent", "planned"] as const;
export type DraftUrgency = (typeof URGENCIES)[number];

export const REQUEST_DRAFT_UNCERTAIN_FIELDS = ["title", "partNumber", "brand", "size", "quantity", "urgency"] as const;
type UncertainField = (typeof REQUEST_DRAFT_UNCERTAIN_FIELDS)[number];

export type RequestDraft = {
  title: string;
  rawPartNumber: string | null;
  brandText: string | null;
  size: string | null;
  quantity: number;
  urgency: DraftUrgency;
  description: string | null;
  transcript: string | null;
  uncertain: UncertainField[];
  followUpQuestion: string | null;
};

const cleanText = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Default follow-up when the model flagged missing details without writing a question. */
export function defaultFollowUp(uncertain: string[]): string | null {
  if (uncertain.includes("partNumber")) return "The part number isn't fully clear. Add a closer photo of the label or type it in.";
  if (uncertain.includes("size")) return "The size isn't clear. Add a closer photo of the markings or type the dimensions.";
  if (uncertain.length) return "Some details are unclear. Check the highlighted fields or add a clearer photo.";
  return null;
}

/** Coerce whatever the model returned into the fixed request-draft shape the app expects. */
export function normalizeRequestDraft(raw: unknown): RequestDraft {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const title = cleanText(r.title, 200);
  const rawPartNumber = cleanText(r.partNumber, 80) || null;
  const brandText = cleanText(r.brand, 80) || null;
  const size = cleanText(r.size, 80) || null;
  const description = cleanText(r.description, 1000) || null;
  const transcript = cleanText(r.transcript, 2000) || null;

  const qtyRaw = typeof r.quantity === "number" ? r.quantity : Number(String(r.quantity ?? "").trim());
  let quantity = Number.isFinite(qtyRaw) ? Math.floor(qtyRaw) : 1;
  let qtyBad = !Number.isFinite(qtyRaw) || quantity < 1;
  if (quantity < 1) quantity = 1;
  if (quantity > 100000) quantity = 100000;

  const urgencyRaw = cleanText(r.urgency, 20).toLowerCase();
  let urgency: DraftUrgency = (URGENCIES as readonly string[]).includes(urgencyRaw) ? (urgencyRaw as DraftUrgency) : "urgent";
  const urgencyBad = !(URGENCIES as readonly string[]).includes(urgencyRaw);

  const allowed = new Set<string>(REQUEST_DRAFT_UNCERTAIN_FIELDS);
  const uncertain: UncertainField[] = [];
  const push = (f: UncertainField) => {
    if (!uncertain.includes(f)) uncertain.push(f);
  };
  if (Array.isArray(r.uncertain)) {
    for (const item of r.uncertain) {
      const key = typeof item === "string" ? item.trim() : "";
      if (allowed.has(key)) push(key as UncertainField);
    }
  }
  if (!title) push("title");
  if (!rawPartNumber) push("partNumber");
  if (qtyBad) {
    qtyBad = true;
    push("quantity");
  }
  if (urgencyBad) push("urgency");

  const followRaw = cleanText(r.followUpQuestion, 300) || null;
  return {
    title,
    rawPartNumber,
    brandText,
    size,
    quantity,
    urgency,
    description,
    transcript,
    uncertain,
    followUpQuestion: followRaw ?? defaultFollowUp(uncertain),
  };
}

const REQUEST_DRAFT_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    partNumber: { type: "STRING" },
    brand: { type: "STRING" },
    size: { type: "STRING" },
    quantity: { type: "INTEGER" },
    urgency: { type: "STRING", enum: [...URGENCIES] },
    description: { type: "STRING" },
    transcript: { type: "STRING" },
    uncertain: { type: "ARRAY", items: { type: "STRING" } },
    followUpQuestion: { type: "STRING" },
  },
  required: ["title", "partNumber", "brand", "size", "quantity", "urgency", "description", "transcript", "uncertain", "followUpQuestion"],
};

const REQUEST_DRAFT_SYSTEM = `You extract industrial spare-part requests for Spare Setu, an Indian B2B marketplace for factories, dealers and repair shops.
The user may send a photo of a part, bearing box, nameplate, bill or shelf label, and/or a voice note in Marathi, Hindi or English.
Fill the request fields from BOTH inputs:
- title: concise part name a supplier would recognise (e.g. "Deep groove ball bearing", "V-belt B-52").
- partNumber: the part number / designation printed on the part or box (e.g. "6205-2RS"). Only if readable; never invent it.
- brand: manufacturer/brand if visible or spoken (e.g. "SKF").
- size: dimensions/specs such as "25×52×15 mm", "B section", "40 mm shaft" if visible or spoken.
- quantity: integer pieces requested (default 1 if not stated).
- urgency: "line_down" for machine down / emergency / तातडीने / line band; "urgent" for needed today/tomorrow (default); "planned" for routine/planned purchase.
- description: extra useful details (condition, machine, notes) in one short sentence.
- transcript: exact words heard in the voice note in its original language (empty string if no audio).
- uncertain: list of field keys among title, partNumber, brand, size, quantity, urgency that are missing, unreadable or guessed.
- followUpQuestion: one short question asking for the most important missing detail (for example a clearer photo of the part number) if any important field is missing or unclear; otherwise empty string.
If the image is unreadable, return empty fields, mark them uncertain and ask for a clearer photo.`;

export async function extractRequestDraft(input: { image?: AiFile; audio?: AiFile; opts?: GeminiOptions }): Promise<RequestDraft> {
  if (!input.image && !input.audio) throw new AppError(422, "UNPROCESSABLE", "Attach a photo or a voice note first");
  const files: AiFile[] = [];
  if (input.image) files.push(input.image);
  if (input.audio) files.push(input.audio);
  const raw = await geminiJson<Record<string, unknown>>({
    system: REQUEST_DRAFT_SYSTEM,
    userText: "Read the attached photo and/or voice note and return the request draft JSON.",
    files,
    schema: REQUEST_DRAFT_SCHEMA,
    opts: input.opts,
  });
  return normalizeRequestDraft(raw);
}

// ------------------------------------------------------------------ V3: inventory register extraction

export type InventoryDraftRow = {
  title: string;
  rawPartNumber?: string;
  brandText?: string;
  quantity: number;
  unitPricePaise?: number | null;
};

const INVENTORY_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          partNumber: { type: "STRING" },
          brand: { type: "STRING" },
          quantity: { type: "INTEGER" },
          unitPriceRupees: { type: "NUMBER" },
        },
        required: ["title", "partNumber", "brand", "quantity", "unitPriceRupees"],
      },
    },
  },
  required: ["items"],
};

const INVENTORY_SYSTEM = `You turn OCR lines from an Indian spare-parts stock register or supplier bill into stock rows for Spare Setu.
Ignore headers ("Sr No", "Description", "Qty", "Rate", "Amount", "HSN", "GST") and blank/garbage lines. Merge wrapped description lines into one item when obvious.
For each real item return:
- title: part description/name (max 200 chars)
- partNumber: part number / code if present, else empty string
- brand: make/brand if present, else empty string
- quantity: integer quantity (default 1 if absent)
- unitPriceRupees: unit rate in rupees if present (accept ₹/Rs/INR formats), otherwise -1.
Do not invent items or prices.`;

export function normalizeInventoryRows(raw: unknown): InventoryDraftRow[] {
  const list = raw && typeof raw === "object" ? (raw as { items?: unknown }).items : null;
  if (!Array.isArray(list)) throw aiUnavailable("The register couldn't be read. Use the local parser or review manually.");
  const out: InventoryDraftRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const title = cleanText(r.title, 200);
    if (!title) continue;
    const rawPartNumber = cleanText(r.partNumber, 80) || undefined;
    const brandText = cleanText(r.brand, 80) || undefined;
    const qtyRaw = typeof r.quantity === "number" ? r.quantity : Number(String(r.quantity ?? "").trim());
    const quantity = Number.isFinite(qtyRaw) ? Math.max(0, Math.floor(qtyRaw)) : 1;
    const priceRaw = typeof r.unitPriceRupees === "number" ? r.unitPriceRupees : Number(String(r.unitPriceRupees ?? "").trim());
    const unitPricePaise = Number.isFinite(priceRaw) && priceRaw >= 0 ? Math.round(priceRaw * 100) : null;
    out.push({ title, rawPartNumber, brandText, quantity, unitPricePaise });
  }
  return out;
}

export async function extractInventoryRows(lines: string[], opts?: GeminiOptions): Promise<InventoryDraftRow[]> {
  const cleaned = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 200);
  if (!cleaned.length) return [];
  const raw = await geminiJson<Record<string, unknown>>({
    system: INVENTORY_SYSTEM,
    userText: `OCR lines:\n${cleaned.join("\n")}`,
    schema: INVENTORY_SCHEMA,
    opts,
  });
  return normalizeInventoryRows(raw);
}

// ------------------------------------------------------------------ V4: substitute explanation

const SUBSTITUTE_EXPLAIN_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  properties: { explanation: { type: "STRING" } },
  required: ["explanation"],
};

const SUBSTITUTE_EXPLAIN_SYSTEM = `You explain, in plain language for an Indian factory maintenance technician, why a bearing substitute was verified by Spare Setu's rule engine.
Rules you must follow:
- Only use the facts given below. Never invent dimensions, brands, clearances or part numbers.
- Dimensions (bore, outer diameter, width) have already been matched exactly by the engine.
- Mention the seal difference and any warning if present.
- Keep it to 2–3 short sentences, simple English (the app translates other copy; write in English).
- Do not give a final "safe to use" verdict — the technician must approve the substitute.`;

export type BearingSubstituteExplanationInput = {
  requested: {
    partNumber: string;
    designation: string;
    boreMm: number;
    odMm: number;
    widthMm: number;
    sealLabel: string;
  };
  alternative: {
    partNumber: string;
    brand: string | null;
    designation: string;
    boreMm: number;
    odMm: number;
    widthMm: number;
    sealLabel: string;
  };
  why: string[];
  warning: string | null;
};

export async function explainBearingSubstitute(input: BearingSubstituteExplanationInput, opts?: GeminiOptions): Promise<string> {
  const raw = await geminiJson<Record<string, unknown>>({
    system: SUBSTITUTE_EXPLAIN_SYSTEM,
    userText: JSON.stringify(input),
    schema: SUBSTITUTE_EXPLAIN_SCHEMA,
    opts,
  });
  const explanation = cleanText(raw.explanation, 1200);
  if (!explanation) throw aiUnavailable("Couldn't generate an explanation right now.");
  return explanation;
}
