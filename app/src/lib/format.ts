import { getEffectiveLocale, localeTags, translate } from "./i18n";

/** Intl formatters are rebuilt per call so they follow the active locale. */
export const localeTag = () => localeTags[getEffectiveLocale()];

const inr = () =>
  new Intl.NumberFormat(localeTag(), { style: "currency", currency: "INR", maximumFractionDigits: 2 });

/** Money is integer paise on the wire. */
export const rupees = (paise: number | null | undefined) =>
  paise == null ? translate("format.priceOnRequest") : inr().format(paise / 100);

/** Plain localized number (no currency), e.g. counts and quantities. */
export const num = (n: number) => new Intl.NumberFormat(localeTag()).format(n);

export const km = (d: number | null | undefined) =>
  d == null
    ? ""
    : d < 1
      ? translate("format.meters", { count: num(Math.round(d * 1000)) })
      : translate("format.kilometers", { count: num(Number(d.toFixed(1))) });

export const eta = (min: number | null | undefined) =>
  min == null
    ? ""
    : min < 60
      ? translate("format.minutes", { count: num(min) })
      : translate("format.hours", { count: num(Math.round(min / 60)) });

export function ago(iso: string | Date) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return translate("format.justNow");
  if (s < 3600) return translate("format.minutesAgo", { count: num(Math.floor(s / 60)) });
  if (s < 86400) return translate("format.hoursAgo", { count: num(Math.floor(s / 3600)) });
  return translate("format.daysAgo", { count: num(Math.floor(s / 86400)) });
}

/** Short localized date, e.g. "15 Dec" / "15 डिसें". */
export const shortDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString(localeTag(), { day: "numeric", month: "short" });

export const label = (v: string) => v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

const CONDITIONS = ["new", "new_old_stock", "refurbished", "used_working", "for_repair"] as const;
export type ConditionKey = (typeof CONDITIONS)[number];

export const conditionKeys = CONDITIONS;

export const conditionLabel = (c: string) =>
  (CONDITIONS as readonly string[]).includes(c)
    ? translate(`format.condition_${c}` as const)
    : label(c);

export const urgencyLabels = { line_down: "Line down", urgent: "Urgent", planned: "Planned" } as const;
export type Urgency = keyof typeof urgencyLabels;

export const urgencyLabel = (u: string) =>
  u in urgencyLabels ? translate(`format.urgency_${u}` as const) : label(u);

const ORDER_STATUSES = [
  "placed",
  "confirmed",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "completed",
  "cancelled",
  "disputed",
] as const;

export const orderStatusLabel = (status: string) =>
  (ORDER_STATUSES as readonly string[]).includes(status)
    ? translate(`format.order_${status}` as const)
    : translate("format.orderStatusFallback", { status: label(status) });

const REQUEST_STATUSES = ["open", "quoted", "ordered", "fulfilled", "cancelled", "expired"] as const;

export const requestStatusLabel = (status: string) =>
  (REQUEST_STATUSES as readonly string[]).includes(status)
    ? translate(`format.reqStatus_${status}` as const)
    : label(status);

const INVENTORY_STATUSES = ["active", "paused", "out_of_stock", "archived"] as const;

export const inventoryStatusLabel = (status: string) =>
  (INVENTORY_STATUSES as readonly string[]).includes(status)
    ? translate(`format.invStatus_${status}` as const)
    : label(status);

const UNITS = ["piece", "set", "pair", "metre", "kg", "litre", "box", "roll"] as const;

/** Display label for a stored unit value (the value itself stays English). */
export const unitLabel = (unit: string) =>
  (UNITS as readonly string[]).includes(unit) ? translate(`format.unit_${unit}` as const) : unit;

/** Unit word for a count: "piece" for 1, "pieces" otherwise (Hindi/Marathi unit words don't inflect). */
export const unitFor = (count: number, unit: string) =>
  count === 1 || !(UNITS as readonly string[]).includes(unit) ? unitLabel(unit) : translate(`format.unitPl_${unit}` as const);

/** "1 piece", "4 pieces", "2 boxes". */
export const qty = (count: number, unit: string) => `${num(count)} ${unitFor(count, unit)}`;

const VERIFICATION_STATUSES = ["unverified", "pending", "verified", "rejected", "suspended"] as const;

export const verificationStatusLabel = (status: string) =>
  (VERIFICATION_STATUSES as readonly string[]).includes(status)
    ? translate(`format.verStatus_${status}` as const)
    : label(status);

const ROLES = ["owner", "admin", "member", "maintenance", "procurement", "store_keeper", "sales", "viewer"] as const;

export const roleLabel = (role: string) =>
  (ROLES as readonly string[]).includes(role) ? translate(`format.role_${role}` as const) : label(role);

/** Seller/business types reuse the listingBrowser strings. */
const SELLER_TYPE_KEYS: Record<string, string> = {
  dealer: "listingBrowser.sellerDealer",
  distributor: "listingBrowser.sellerDistributor",
  manufacturer: "listingBrowser.sellerManufacturer",
  repair_shop: "listingBrowser.sellerRepairShop",
};

export const sellerTypeLabel = (type: string) =>
  SELLER_TYPE_KEYS[type] ? translate(SELLER_TYPE_KEYS[type]) : label(type);

/** "Hingna Test Engineering" → "HT". Used for avatar fallbacks. */
export const initials = (name?: string | null) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";
