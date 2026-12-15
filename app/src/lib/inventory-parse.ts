import type { InventoryDraft } from "@/stores/inventory-draft";

export type ParsedDraft = Omit<InventoryDraft, "key">;

const HEADER_ONLY =
  /^(?:sr\.?\s*no\.?|s\.?\s*no\.?|#|qty|quantity|rate|price|amount|total|description|particulars|item(?:\s*name)?|part(?:\s*no\.?|\s*number|\s*name)?|stock|balance|hsn(?:\s*code)?|gst(?:\s*%)?)[\s.:/-]*$/i;

/**
 * Best-effort parse of OCR lines from a stock register / invoice into editable
 * draft rows. Never trusts the result blindly — the review screen lets the user
 * fix names, part numbers, quantities and prices before saving.
 */
export function linesToDrafts(lines: { text: string }[]): ParsedDraft[] {
  const drafts: ParsedDraft[] = [];
  for (const line of lines) {
    const original = line.text.replace(/\s+/g, " ").trim();
    if (original.length < 2) continue;
    if (HEADER_ONLY.test(original)) continue;

    let rest = original.replace(/^\d{1,3}\s*[.)\]]\s+/, "");

    let unitPricePaise: number | null | undefined;
    const priceMatch = rest.match(/(?:\b(?:rate|price)\s*[:=]?\s*)?(?:₹|rs\.?|inr|@)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
    if (priceMatch && priceMatch.index != null) {
      const value = Number(priceMatch[1]!.replace(/,/g, ""));
      if (Number.isFinite(value) && value >= 0) unitPricePaise = Math.round(value * 100);
      rest = `${rest.slice(0, priceMatch.index)} ${rest.slice(priceMatch.index + priceMatch[0].length)}`;
    }

    let quantity = 1;
    const qtyLabeled = rest.match(/\b(?:qty|quantity)\s*[:=.-]?\s*(\d{1,6})\b/i);
    const qtyUnit = qtyLabeled ? null : rest.match(/(?:^|\s)(\d{1,6})\s*(?:pcs?|nos?|units?|sets?|pairs?|boxes?|kg|mtrs?|meters?)\b/i);
    const qtyMatch = qtyLabeled ?? qtyUnit;
    if (qtyMatch && qtyMatch.index != null) {
      const value = Number(qtyMatch[1]);
      if (Number.isFinite(value) && value >= 0) quantity = Math.floor(value);
      rest = `${rest.slice(0, qtyMatch.index)} ${rest.slice(qtyMatch.index + qtyMatch[0].length)}`;
    }

    rest = rest.replace(/\s+/g, " ").replace(/^[-–—|,:;/ ]+|[-–—|,:;/ ]+$/g, "").trim();
    if (rest.length < 2) rest = original;

    let rawPartNumber: string | undefined;
    let title = rest;
    const tokenMatch = rest.match(/^([A-Z0-9][A-Z0-9\-_/.]{2,})(?:\s+|$)/);
    if (tokenMatch) {
      const token = tokenMatch[1]!;
      const hasDigit = /\d/.test(token);
      const codeLike = hasDigit && (/[A-Z]/i.test(token) || /[-_/.]/.test(token) || token.length >= 4);
      if (codeLike) {
        rawPartNumber = token;
        const remainder = rest.slice(tokenMatch[0].length).trim();
        title = remainder.length >= 2 ? remainder : token;
      }
    }

    drafts.push({
      title: title.slice(0, 200),
      rawPartNumber,
      quantity,
      unitPricePaise,
    });
  }
  if (drafts.length === 0) {
    const fallback = lines.find((l) => l.text.trim().length >= 2);
    if (fallback) {
      drafts.push({ title: fallback.text.replace(/\s+/g, " ").trim().slice(0, 200), quantity: 1 });
    }
  }
  return drafts;
}
