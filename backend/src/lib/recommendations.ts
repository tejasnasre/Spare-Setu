/**
 * Stock recommendations — "which spares should this business keep in stock?"
 *
 * Transparent, explainable heuristic (no ML):
 *   1. Demand: nearby buyer requests in the last 90 days (same radius used for
 *      the business's delivery reach, min 25 km), weighted by urgency and
 *      whether the request got no offers / expired.
 *   2. Sales history: what this business actually sold in the last 180 days.
 *   3. Stock gap: no listing, sold out/paused, or low stock (<= 2 available).
 *
 * Score = demand points + sales points + stock-gap bonus
 *   request weight: line_down 3, urgent 2, planned 1; ×1.5 if no quotes; +1 if expired
 *   sales points:   min(units sold, 20) + 0.5 × min(orders, 10)
 *   gap bonus:      no listing 4, out of stock 3, low stock 2
 *
 * Suggested quantity = ceil(1.5 × (requested units in 90d / 3 + units sold in 180d / 6)),
 * clamped to 1..50 and reduced by available stock. Items with enough stock are omitted.
 */
import { and, eq, gte, ne, sql } from "drizzle-orm";
import { db } from "../db";
import { inventoryItem, order, partRequest } from "../db/schema";
import { distanceKmSql, withinBox } from "./geo";
import { normalizePartNumber } from "./parts";

export const DEMAND_WINDOW_DAYS = 90;
export const SALES_WINDOW_DAYS = 180;
export const LOW_STOCK_THRESHOLD = 2;
export const DEFAULT_RECOMMENDATION_LIMIT = 10;
export const MAX_RECOMMENDATION_LIMIT = 30;
const MIN_RADIUS_KM = 25;
const MAX_RADIUS_KM = 100;
const MAX_SUGGESTED_QUANTITY = 50;

export type RecInventoryRow = {
  id: string;
  title: string;
  rawPartNumber: string | null;
  normalizedPartNumber: string | null;
  brandText: string | null;
  quantity: number;
  reservedQuantity: number;
  unit: string;
  status: string;
};

export type RecRequestRow = {
  id: string;
  organizationId: string;
  title: string;
  rawPartNumber: string | null;
  normalizedPartNumber: string | null;
  brandText: string | null;
  quantity: number;
  unit: string;
  urgency: string;
  quotesCount: number;
  status: string;
};

export type RecOrderRow = {
  id: string;
  quantity: number;
  partSnapshot: { description: string; partNumber: string | null; brand: string | null; condition?: string };
};

export type StockRecommendation = {
  key: string;
  title: string;
  partNumber: string | null;
  brandText: string | null;
  unit: string;
  suggestedQuantity: number;
  availableQuantity: number;
  gapQuantity: number;
  score: number;
  source: "nearby_demand" | "sales_history" | "demand_and_sales";
  listingStatus: "none" | "out_of_stock" | "low" | "in_stock";
  inventoryItemId: string | null;
  signals: {
    requestsLast90d: number;
    ownRequestsLast90d: number;
    lineDownRequests: number;
    unmetRequests: number;
    requestedQuantity: number;
    ordersLast180d: number;
    unitsSoldLast180d: number;
  };
};

export type RecommendationsResult = {
  generatedAt: string;
  radiusKm: number;
  demandWindowDays: number;
  salesWindowDays: number;
  items: StockRecommendation[];
};

export function titleKey(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Stable identity across requests, orders and inventory: normalised part number first, title fallback. */
export function partKey(partNumber: string | null | undefined, title: string): string {
  const pn = normalizePartNumber(partNumber);
  return pn ? `pn:${pn}` : `title:${titleKey(title)}`;
}

export function recommendationRadiusKm(deliveryRadiusKm: number): number {
  return Math.max(MIN_RADIUS_KM, Math.min(MAX_RADIUS_KM, Math.round(deliveryRadiusKm || MIN_RADIUS_KM)));
}

type Candidate = {
  key: string;
  title: string;
  partNumber: string | null;
  brandText: string | null;
  unit: string;
  requestCount: number;
  ownRequestCount: number;
  lineDownRequests: number;
  unmetRequests: number;
  requestedQuantity: number;
  demandScore: number;
  orderCount: number;
  unitsSold: number;
};

export function buildStockRecommendations(input: {
  orgId: string;
  inventory: RecInventoryRow[];
  requests: RecRequestRow[];
  orders: RecOrderRow[];
  limit?: number;
}): StockRecommendation[] {
  const limit = Math.max(1, Math.min(input.limit ?? DEFAULT_RECOMMENDATION_LIMIT, MAX_RECOMMENDATION_LIMIT));
  const candidates = new Map<string, Candidate>();

  function touch(key: string, seed: { title?: string; partNumber?: string | null; brandText?: string | null; unit?: string }) {
    let c = candidates.get(key);
    if (!c) {
      c = {
        key,
        title: seed.title ?? "",
        partNumber: seed.partNumber ?? null,
        brandText: seed.brandText ?? null,
        unit: seed.unit ?? "piece",
        requestCount: 0,
        ownRequestCount: 0,
        lineDownRequests: 0,
        unmetRequests: 0,
        requestedQuantity: 0,
        demandScore: 0,
        orderCount: 0,
        unitsSold: 0,
      };
      candidates.set(key, c);
    } else if (!c.title && seed.title) c.title = seed.title;
    if (!c.partNumber && seed.partNumber) c.partNumber = seed.partNumber;
    if (!c.brandText && seed.brandText) c.brandText = seed.brandText;
    if (!c.unit && seed.unit) c.unit = seed.unit;
    return c;
  }

  // Inventory grouped by part key. Archived listings do not count as stock.
  const stock = new Map<string, { available: number; active: number; items: RecInventoryRow[] }>();
  for (const item of input.inventory) {
    const key = partKey(item.normalizedPartNumber ?? item.rawPartNumber, item.title);
    const group = stock.get(key) ?? { available: 0, active: 0, items: [] };
    if (item.status !== "archived") {
      group.items.push(item);
      if (item.status === "active") {
        group.active++;
        group.available += Math.max(0, item.quantity - item.reservedQuantity);
      }
    }
    stock.set(key, group);
    if (item.status !== "archived") {
      touch(key, { title: item.title, partNumber: item.rawPartNumber, brandText: item.brandText, unit: item.unit });
    }
  }

  // Demand: nearby requests (including the business's own requests for parts it consumes).
  for (const r of input.requests) {
    if (r.status === "cancelled") continue;
    const key = partKey(r.normalizedPartNumber ?? r.rawPartNumber, r.title);
    const c = touch(key, { title: r.title, partNumber: r.rawPartNumber, brandText: r.brandText, unit: r.unit });
    const urgencyWeight = r.urgency === "line_down" ? 3 : r.urgency === "urgent" ? 2 : 1;
    const unmet = r.quotesCount === 0;
    let weight = urgencyWeight * (unmet ? 1.5 : 1);
    if (r.status === "expired") weight += 1;
    c.requestCount++;
    if (r.organizationId === input.orgId) c.ownRequestCount++;
    if (r.urgency === "line_down") c.lineDownRequests++;
    if (unmet) c.unmetRequests++;
    c.requestedQuantity += Math.max(1, r.quantity);
    c.demandScore += weight;
  }

  // Sales history: non-cancelled orders sold by this business.
  for (const o of input.orders) {
    const snap = o.partSnapshot;
    const key = partKey(snap.partNumber, snap.description);
    const c = touch(key, { title: snap.description, partNumber: snap.partNumber, brandText: snap.brand ?? null });
    c.orderCount++;
    c.unitsSold += Math.max(1, o.quantity);
  }

  const out: StockRecommendation[] = [];
  for (const c of candidates.values()) {
    if (c.requestCount === 0 && c.orderCount === 0) continue;
    if (!c.title) continue;
    const group = stock.get(c.key);
    const existingItems = (group?.items ?? []).slice().sort((a, b) => {
      const avA = Math.max(0, a.quantity - a.reservedQuantity);
      const avB = Math.max(0, b.quantity - b.reservedQuantity);
      const activeA = a.status === "active" ? 0 : 1;
      const activeB = b.status === "active" ? 0 : 1;
      return activeA - activeB || avA - avB;
    });
    const available = group?.active ? group.available : 0;
    const listingStatus: StockRecommendation["listingStatus"] = !existingItems.length
      ? "none"
      : available <= 0
        ? "out_of_stock"
        : available <= LOW_STOCK_THRESHOLD
          ? "low"
          : "in_stock";

    const monthlyDemand = c.requestedQuantity / 3 + c.unitsSold / 6;
    const suggestedQuantity = Math.max(1, Math.min(MAX_SUGGESTED_QUANTITY, Math.ceil(monthlyDemand * 1.5)));
    if (available >= suggestedQuantity) continue; // already enough stock on the shelf
    const gapQuantity = suggestedQuantity - available;
    const gapBonus = listingStatus === "none" ? 4 : listingStatus === "out_of_stock" ? 3 : listingStatus === "low" ? 2 : 0;
    const salesScore = Math.min(c.unitsSold, 20) + Math.min(c.orderCount, 10) * 0.5;
    const score = Math.round((c.demandScore + salesScore + gapBonus) * 100) / 100;
    const source: StockRecommendation["source"] =
      c.requestCount > 0 && c.orderCount > 0 ? "demand_and_sales" : c.requestCount > 0 ? "nearby_demand" : "sales_history";
    out.push({
      key: c.key,
      title: c.title,
      partNumber: c.partNumber,
      brandText: c.brandText,
      unit: c.unit,
      suggestedQuantity,
      availableQuantity: available,
      gapQuantity,
      score,
      source,
      listingStatus,
      // Prefer the active/out-of-stock item to restock; archived-only listings are ignored above.
      inventoryItemId: existingItems[0]?.id ?? null,
      signals: {
        requestsLast90d: c.requestCount,
        ownRequestsLast90d: c.ownRequestCount,
        lineDownRequests: c.lineDownRequests,
        unmetRequests: c.unmetRequests,
        requestedQuantity: c.requestedQuantity,
        ordersLast180d: c.orderCount,
        unitsSoldLast180d: c.unitsSold,
      },
    });
  }

  return out
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.signals.requestsLast90d - a.signals.requestsLast90d ||
        b.signals.unitsSoldLast180d - a.signals.unitsSoldLast180d ||
        a.key.localeCompare(b.key),
    )
    .slice(0, limit);
}

export async function getStockRecommendations(
  orgId: string,
  profile: { lat: number; lng: number; deliveryRadiusKm: number },
  opts: { limit?: number } = {},
): Promise<RecommendationsResult> {
  const now = new Date();
  const radiusKm = recommendationRadiusKm(profile.deliveryRadiusKm);
  const demandSince = new Date(now.getTime() - DEMAND_WINDOW_DAYS * 864e5);
  const salesSince = new Date(now.getTime() - SALES_WINDOW_DAYS * 864e5);
  const dist = distanceKmSql(partRequest.lat, partRequest.lng, profile.lat, profile.lng);

  const [inventoryRows, requestRows, orderRows] = await Promise.all([
    db
      .select({
        id: inventoryItem.id,
        title: inventoryItem.title,
        rawPartNumber: inventoryItem.rawPartNumber,
        normalizedPartNumber: inventoryItem.normalizedPartNumber,
        brandText: inventoryItem.brandText,
        quantity: inventoryItem.quantity,
        reservedQuantity: inventoryItem.reservedQuantity,
        unit: inventoryItem.unit,
        status: inventoryItem.status,
      })
      .from(inventoryItem)
      .where(eq(inventoryItem.organizationId, orgId))
      .limit(2000),
    db
      .select({
        id: partRequest.id,
        organizationId: partRequest.organizationId,
        title: partRequest.title,
        rawPartNumber: partRequest.rawPartNumber,
        normalizedPartNumber: partRequest.normalizedPartNumber,
        brandText: partRequest.brandText,
        quantity: partRequest.quantity,
        unit: partRequest.unit,
        urgency: partRequest.urgency,
        quotesCount: partRequest.quotesCount,
        status: partRequest.status,
      })
      .from(partRequest)
      .where(
        and(
          gte(partRequest.createdAt, demandSince),
          ne(partRequest.status, "cancelled"),
          withinBox(partRequest.lat, partRequest.lng, profile.lat, profile.lng, radiusKm),
          sql`${dist} <= ${radiusKm}`,
        ),
      )
      .limit(1000),
    db
      .select({ id: order.id, quantity: order.quantity, partSnapshot: order.partSnapshot })
      .from(order)
      .where(and(eq(order.sellerOrganizationId, orgId), gte(order.createdAt, salesSince), ne(order.status, "cancelled")))
      .limit(1000),
  ]);

  return {
    generatedAt: now.toISOString(),
    radiusKm,
    demandWindowDays: DEMAND_WINDOW_DAYS,
    salesWindowDays: SALES_WINDOW_DAYS,
    items: buildStockRecommendations({
      orgId,
      inventory: inventoryRows,
      requests: requestRows,
      orders: orderRows,
      limit: opts.limit,
    }),
  };
}
