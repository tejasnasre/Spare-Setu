/**
 * Part number normalisation. Shop-floor data writes the same bearing as
 * "6205-2RS", "6205 2RS", "6205.2rs" — all normalise to "62052RS".
 */
export function normalizePartNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const n = raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return n.length >= 2 ? n : null;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Build a safe prefix tsquery from free text: "skf 6205" -> "skf:* & 6205:*". */
export function toTsQuery(q: string): string | null {
  const terms = q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^0-9a-zऀ-ॿ]/g, ""))
    .filter((t) => t.length > 0)
    .slice(0, 8);
  return terms.length ? terms.map((t) => `${t}:*`).join(" & ") : null;
}
