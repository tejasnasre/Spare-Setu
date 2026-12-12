import { t } from "elysia";

/**
 * Enum schema WITHOUT a default. (Elysia's t.UnionEnum injects `default: values[0]`,
 * which would silently fill omitted optional fields — e.g. urgency → "line_down".)
 */
export function oneOf<const T extends readonly [string | number, ...(string | number)[]]>(values: T) {
  const schema = t.UnionEnum(values as unknown as (string | number)[] & T);
  delete (schema as { default?: unknown }).default;
  return schema;
}

export const Pagination = t.Object({
  cursor: t.Optional(t.String({ maxLength: 64 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 20 })),
});

/** IDs are UUIDv7 (time-ordered), so `id < cursor` ordered by id desc is a stable keyset cursor. */
export function page<T extends { id: string }>(rows: T[], limit: number) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1]!.id : null };
}

export const Id = t.String({ minLength: 8, maxLength: 64, pattern: "^[A-Za-z0-9_-]+$" });
export const Lat = t.Number({ minimum: 6, maximum: 38 }); // India bounds
export const Lng = t.Number({ minimum: 68, maximum: 98 });
export const Paise = t.Integer({ minimum: 0, maximum: 1_000_000_000_00 });
export const GstRate = oneOf([0, 0.25, 3, 5, 12, 18, 28]);
export const Condition = oneOf(["new", "new_old_stock", "refurbished", "used_working", "for_repair"]);
export const Unit = oneOf(["piece", "set", "pair", "metre", "kg", "litre", "box", "roll"]);
export const PaymentTermsT = oneOf(["advance", "cash_on_delivery", "upi_on_delivery", "credit_7", "credit_15", "credit_30"]);
export const FulfilmentT = oneOf(["pickup", "seller_delivery", "third_party_courier"]);
export const ShortText = (max = 200) => t.String({ minLength: 1, maxLength: max });
