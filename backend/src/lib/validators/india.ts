/**
 * Validators for Indian business identifiers. These are format + checksum checks only;
 * they prove the number is well-formed, not that it is registered. Registration is
 * proven by KYB document review (and, later, a GSP lookup — see Solution.md roadmap).
 */
const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Valid GST state codes (01–38 plus 97 Other Territory, 99 Centre Jurisdiction). */
const GST_STATE_CODES = new Set([
  ...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, "0")),
  "97",
  "99",
]);

export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const UDYAM_RE = /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/;
export const PINCODE_RE = /^[1-9][0-9]{5}$/;
export const IN_MOBILE_RE = /^\+91[6-9][0-9]{9}$/;

/** GSTIN check digit (mod-36 weighted algorithm used by GSTN). */
export function gstinChecksum(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = GST_CHARS.indexOf(first14[i]!);
    const product = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36]!;
}

export function validateGstin(raw: string): { ok: true; gstin: string; stateCode: string; pan: string } | { ok: false; reason: string } {
  const g = raw.trim().toUpperCase();
  if (!GSTIN_RE.test(g)) return { ok: false, reason: "GSTIN format is invalid" };
  const state = g.slice(0, 2);
  if (!GST_STATE_CODES.has(state)) return { ok: false, reason: "GSTIN state code is invalid" };
  if (gstinChecksum(g.slice(0, 14)) !== g[14]) return { ok: false, reason: "GSTIN checksum does not match" };
  return { ok: true, gstin: g, stateCode: state, pan: g.slice(2, 12) };
}

export function normalizePan(raw: string) {
  const p = raw.trim().toUpperCase();
  return PAN_RE.test(p) ? p : null;
}
export function normalizeUdyam(raw: string) {
  const u = raw.trim().toUpperCase();
  return UDYAM_RE.test(u) ? u : null;
}

/** Accepts 98765 43210, 09876543210, +91-98765-43210 → +919876543210. */
export function normalizeIndianMobile(raw: string): string | null {
  let d = raw.replace(/[^0-9]/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  const e164 = `+91${d}`;
  return IN_MOBILE_RE.test(e164) ? e164 : null;
}

export const STATE_BY_CODE: Record<string, string> = {
  "27": "Maharashtra", "24": "Gujarat", "29": "Karnataka", "33": "Tamil Nadu", "23": "Madhya Pradesh",
  "22": "Chhattisgarh", "36": "Telangana", "37": "Andhra Pradesh", "07": "Delhi", "09": "Uttar Pradesh",
  "06": "Haryana", "08": "Rajasthan", "03": "Punjab", "19": "West Bengal", "21": "Odisha", "10": "Bihar",
  "20": "Jharkhand", "32": "Kerala", "30": "Goa", "05": "Uttarakhand", "02": "Himachal Pradesh",
};
