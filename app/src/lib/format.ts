const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

/** Money is integer paise on the wire. */
export const rupees = (paise: number | null | undefined) => (paise == null ? "Price on request" : inr.format(paise / 100));

export const km = (d: number | null | undefined) => (d == null ? "" : d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`);

export const eta = (min: number | null | undefined) => (min == null ? "" : min < 60 ? `${min} min` : `${Math.round(min / 60)} h`);

export function ago(iso: string | Date) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export const label = (v: string) => v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export const conditionLabels: Record<string, string> = {
  new: "New",
  new_old_stock: "New old stock",
  refurbished: "Refurbished",
  used_working: "Used – working",
  for_repair: "For repair",
};

export const urgencyLabels = { line_down: "Line down", urgent: "Urgent", planned: "Planned" } as const;
export type Urgency = keyof typeof urgencyLabels;

export const orderStatusLabels: Record<string, string> = {
  placed: "Placed",
  confirmed: "Confirmed",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "Disputed",
};

/** "Hingna Test Engineering" → "HT". Used for avatar fallbacks. */
export const initials = (name?: string | null) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";
