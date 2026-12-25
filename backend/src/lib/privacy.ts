/**
 * Private mode: who may see whose name, and when (docs/private-mode.md).
 *
 * The factory that has the part is often a rival of the factory that needs it, so it will not put its
 * stock or its name on show. In private mode:
 *   - stock is never listed, searched, counted or sent to an AI provider. It is only matched against
 *     requests to decide whom to ask, and the buyer is not told there was a match;
 *   - names are swapped in two steps, so the seller always has the last word:
 *       buyer accepts the offer    → the seller sees who the buyer is
 *       seller confirms the order  → the buyer sees who the seller is (the GST invoice names both anyway)
 *     A seller that declines instead is never named.
 *
 * Until then the other side learns one thing: whether Spare Setu verified the business. Not its type,
 * rating or distance. Launch areas have 10-15 factories, so "a factory, 4.5 stars, 5 km away" is a name.
 *
 * Hidden means missing from the response, never "sent but blurred in the app".
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { businessProfile, inventoryItem, order, partRequest, quote } from "../db/schema";
import { unprocessable } from "./errors";

type Profile = typeof businessProfile.$inferSelect;
type QuoteRow = typeof quote.$inferSelect;

/** Stock anyone may see. Any query whose rows can reach another business must include this. */
export const listedPublicly = sql`${inventoryItem.organizationId} in (select ${businessProfile.organizationId} from ${businessProfile} where not ${businessProfile.privateMode})`;

// ---------------------------------------------------------------- when is a name visible?
/** The seller of an unnamed offer is named by confirming the order. */
export const sellerIsHidden = (o: { sellerHidden: boolean; confirmedAt: Date | null }) => o.sellerHidden && !o.confirmedAt;

/**
 * How far a buyer and a supplier got on one request. `placed` names a hidden buyer to the supplier,
 * `confirmed` names a hidden seller to the buyer. Per request on purpose: having dealt once doesn't
 * entitle anyone to recognise the other in their next request or offer.
 */
export async function dealState(requestId: string, sellerOrgId: string) {
  const [d] = await db
    .select({ placed: sql<boolean>`count(*) > 0`, confirmed: sql<boolean>`count(${order.confirmedAt}) > 0` })
    .from(order)
    .where(and(eq(order.requestId, requestId), eq(order.sellerOrganizationId, sellerOrgId)));
  return d!;
}

/** SQL form of "this supplier can't see the buyer's name yet", for lists of requests. */
export const buyerIsHiddenFrom = (sellerOrgId: string) =>
  sql<boolean>`(${partRequest.buyerHidden} and not exists (select 1 from ${order} where ${order.requestId} = ${partRequest.id} and ${order.sellerOrganizationId} = ${sellerOrgId}))`;

// ---------------------------------------------------------------- what to show instead
/** Readable stand-ins for a name. The app shows its own translated text; older builds show these. */
export const HIDDEN_NAME = { buyer: "Buyer (name hidden)", seller: "Seller (name hidden)" } as const;

/** Counterpart of `publicBusiness()`. Think twice before adding a field: see the note on small areas above. */
export const hiddenBusiness = (side: keyof typeof HIDDEN_NAME, p: Profile) => ({
  id: null,
  hidden: true as const,
  name: HIDDEN_NAME[side],
  verificationStatus: p.verificationStatus,
});

/** Takes the place of the seller's legal snapshot on an order it hasn't confirmed yet. */
export const HIDDEN_PARTY = { organizationId: null, legalName: "Seller (name hidden until they confirm)", tradeName: null, gstin: null, address: "", stateCode: "", phone: "" };

/** A quote as the buyer may see it. Ids go too: they would link this offer to the seller's other ones. */
export function quoteForBuyer(q: QuoteRow, hidden: boolean) {
  if (!hidden) return { ...q, sellerHidden: false };
  const { organizationId, createdByUserId, inventoryItemId, ...rest } = q;
  return { ...rest, sellerHidden: true };
}

/** A supplier's own offer. Whoever approved it as a substitute works for the buyer, so their name waits too. */
export const quoteForSeller = (q: QuoteRow, buyerHidden: boolean): QuoteRow =>
  buyerHidden ? { ...q, substituteApprovedByUserId: null, substituteApprovedByName: null, substituteApprovalNote: null } : q;

// ---------------------------------------------------------------- free text
/** Indian mobile numbers and email addresses. */
export const CONTACT_RE = /(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|[\w.+-]+@[\w-]+\.[\w.]+/;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/;
const PLOT_RE = /\bplot\s*(no\.?|number|#)?\s*[a-z]?[\s-]?\d/i;
const LEGAL_WORDS = /\b(private|pvt|public|limited|ltd|llp|company|co|corporation|corp|inc)\b/g;

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const squash = (s: string) => words(s).replace(/ /g, "");

/** Does this text give the business away: its name, tax ids, contact details or address? */
export function identifies(text: string, p: Pick<Profile, "legalName" | "tradeName" | "gstin" | "pan" | "contactPhone" | "website" | "addressLine1">): boolean {
  if (EMAIL_RE.test(text) || PLOT_RE.test(text)) return true;
  if (text.replace(/\D/g, "").includes(p.contactPhone.slice(-10))) return true;
  const names = [p.legalName, p.tradeName].flatMap((n) => {
    if (!n) return [];
    // "Asha Forge Pvt. Ltd." is also signed "Asha Forge", but "Metal Co." must not ban the word "metal".
    const core = words(words(n).replace(LEGAL_WORDS, " "));
    return core.includes(" ") ? [n, core] : [n];
  });
  const site = p.website?.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0];
  const haystack = squash(text);
  return [...names, p.gstin, p.pan, site, p.addressLine1].some((v) => {
    const needle = v ? squash(v) : "";
    return needle.length >= 5 && haystack.includes(needle);
  });
}

/** People sign their notes out of habit; stop a hidden business from naming itself by accident. */
export function assertUnnamed(p: Profile, fields: Record<string, string | null | undefined>) {
  for (const [field, text] of Object.entries(fields)) {
    if (text && identifies(text, p)) {
      throw unprocessable("This includes your business name, address or contact details. Remove them to stay hidden. They are shared once you both agree to the deal.", { field });
    }
  }
}
