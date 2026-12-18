import { describe, expect, test } from "bun:test";
import {
  buildStockRecommendations,
  DEMAND_WINDOW_DAYS,
  LOW_STOCK_THRESHOLD,
  partKey,
  recommendationRadiusKm,
  SALES_WINDOW_DAYS,
  titleKey,
  type RecInventoryRow,
  type RecOrderRow,
  type RecRequestRow,
} from "../src/lib/recommendations";

const now = new Date();

const inv = (over: Partial<RecInventoryRow> = {}): RecInventoryRow => ({
  id: "inv-1",
  title: "SKF bearing 6205-2RS",
  rawPartNumber: "6205-2RS",
  normalizedPartNumber: "62052RS",
  brandText: "SKF",
  quantity: 5,
  reservedQuantity: 0,
  unit: "piece",
  status: "active",
  ...over,
});

const req = (over: Partial<RecRequestRow> = {}): RecRequestRow => ({
  id: "req-1",
  organizationId: "buyer-org",
  title: "Line sensor for conveyor",
  rawPartNumber: "REC-8801",
  normalizedPartNumber: "REC8801",
  brandText: "Omron",
  quantity: 3,
  unit: "piece",
  urgency: "line_down",
  quotesCount: 0,
  status: "open",
  ...over,
});

const ord = (over: Partial<RecOrderRow> = {}): RecOrderRow => ({
  id: "ord-1",
  quantity: 2,
  partSnapshot: { description: "SKF bearing 6205-2RS", partNumber: "6205-2RS", brand: "SKF", condition: "new" },
  ...over,
});

describe("stock recommendation helpers", () => {
  test("partKey prefers normalised part number and falls back to normalised title", () => {
    expect(partKey("6205-2RS", "SKF bearing")).toBe("pn:62052RS");
    expect(partKey("  rec 8801 ", "sensor")).toBe("pn:REC8801");
    expect(partKey(null, "  Brake   Pad, Set!! ")).toBe("title:brake pad set");
    expect(titleKey("Brake Pad Set")).toBe("brake pad set");
  });

  test("recommendation radius is clamped to 25..100 km and windows are fixed", () => {
    expect(recommendationRadiusKm(0)).toBe(25);
    expect(recommendationRadiusKm(15)).toBe(25);
    expect(recommendationRadiusKm(40)).toBe(40);
    expect(recommendationRadiusKm(500)).toBe(100);
    expect(DEMAND_WINDOW_DAYS).toBe(90);
    expect(SALES_WINDOW_DAYS).toBe(180);
    expect(LOW_STOCK_THRESHOLD).toBe(2);
  });
});

describe("buildStockRecommendations", () => {
  test("recommends a new part from unmet line-down demand", () => {
    const items = buildStockRecommendations({
      orgId: "dealer-org",
      inventory: [],
      requests: [req()],
      orders: [],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: "pn:REC8801",
      title: "Line sensor for conveyor",
      partNumber: "REC-8801",
      brandText: "Omron",
      unit: "piece",
      suggestedQuantity: 2, // ceil(1.5 * (3 / 3)) = ceil(1.5)
      availableQuantity: 0,
      gapQuantity: 2,
      score: 8.5, // line_down 3 * 1.5 unmet = 4.5 + no-listing bonus 4
      source: "nearby_demand",
      listingStatus: "none",
      inventoryItemId: null,
      signals: {
        requestsLast90d: 1,
        ownRequestsLast90d: 0,
        lineDownRequests: 1,
        unmetRequests: 1,
        requestedQuantity: 3,
        ordersLast180d: 0,
        unitsSoldLast180d: 0,
      },
    });
  });

  test("skips parts that already have enough stock", () => {
    const items = buildStockRecommendations({
      orgId: "dealer-org",
      inventory: [inv({ id: "inv-bearing", quantity: 10, reservedQuantity: 0 })],
      requests: [req({ id: "r1", title: "Bearing", rawPartNumber: "6205-2RS", normalizedPartNumber: "62052RS", quantity: 4 })],
      orders: [],
    });
    // Suggested 2, available 10 -> already covered (also covers reserved quantity reducing available below suggested).
    expect(items).toEqual([]);
    const low = buildStockRecommendations({
      orgId: "dealer-org",
      inventory: [inv({ id: "inv-bearing", quantity: 10, reservedQuantity: 9 })],
      requests: [req({ id: "r1", title: "Bearing", rawPartNumber: "6205-2RS", normalizedPartNumber: "62052RS", quantity: 4 })],
      orders: [],
    });
    expect(low).toHaveLength(1);
    expect(low[0]).toMatchObject({ availableQuantity: 1, suggestedQuantity: 2, gapQuantity: 1, listingStatus: "low", inventoryItemId: "inv-bearing" });
  });

  test("low-stock restock gap uses available stock", () => {
    const items = buildStockRecommendations({
      orgId: "dealer-org",
      inventory: [inv({ id: "inv-low", title: "V belt B-52", rawPartNumber: "B-52", normalizedPartNumber: "B52", quantity: 2 })],
      requests: [
        req({ title: "V belt", rawPartNumber: "B-52", normalizedPartNumber: "B52", quantity: 4, urgency: "planned", quotesCount: 1, status: "quoted" }),
        req({ id: "req-2", title: "V belt", rawPartNumber: "B-52", normalizedPartNumber: "B52", quantity: 4, urgency: "planned", quotesCount: 1, status: "quoted" }),
      ],
      orders: [],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: "pn:B52",
      suggestedQuantity: 4, // requested 8 / 3 = 2.667 * 1.5 = 4
      availableQuantity: 2,
      gapQuantity: 2,
      listingStatus: "low",
      score: 4, // demand 1 + 1 = 2, low-stock gap bonus 2
    });
  });

  test("restocks a sold-out item from sales history", () => {
    const items = buildStockRecommendations({
      orgId: "dealer-org",
      inventory: [inv({ id: "inv-out", quantity: 0, status: "out_of_stock" })],
      requests: [],
      orders: [ord({ id: "o1", quantity: 3 }), ord({ id: "o2", quantity: 2 })],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: "pn:62052RS",
      title: "SKF bearing 6205-2RS",
      suggestedQuantity: 2, // units 5 / 6 = 0.833 * 1.5 = 1.25 -> 2
      availableQuantity: 0,
      gapQuantity: 2,
      listingStatus: "out_of_stock",
      inventoryItemId: "inv-out",
      source: "sales_history",
      score: 9, // sales 5 + 0.5*2 orders = 6 + out_of_stock gap 3
      signals: {
        requestsLast90d: 0,
        ownRequestsLast90d: 0,
        lineDownRequests: 0,
        unmetRequests: 0,
        requestedQuantity: 0,
        ordersLast180d: 2,
        unitsSoldLast180d: 5,
      },
    });
  });

  test("groups requests and orders by part number, counts own requests and combines demand with sales", () => {
    const items = buildStockRecommendations({
      orgId: "biz-org",
      inventory: [],
      requests: [
        req({ id: "r1", organizationId: "biz-org", title: "Brake Pad Set", rawPartNumber: null, normalizedPartNumber: null, brandText: null, quantity: 1, urgency: "urgent", quotesCount: 0, status: "expired" }),
        req({ id: "r2", title: "brake pad set!", rawPartNumber: null, normalizedPartNumber: null, brandText: null, quantity: 2, urgency: "planned", quotesCount: 2, status: "quoted" }),
      ],
      orders: [{ id: "o1", quantity: 4, partSnapshot: { description: "Brake Pad Set", partNumber: null, brand: null } }],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: "title:brake pad set",
      source: "demand_and_sales",
      suggestedQuantity: 3, // ceil(1.5 * (3/3 + 4/6)) = ceil(2.5)
      score: 13.5, // own urgent unmet expired = 2*1.5+1 = 4; other planned quoted = 1; sales 4+0.5 = 4.5; no-listing 4
      signals: {
        requestsLast90d: 2,
        ownRequestsLast90d: 1,
        lineDownRequests: 0,
        unmetRequests: 1,
        requestedQuantity: 3,
        ordersLast180d: 1,
        unitsSoldLast180d: 4,
      },
    });
  });

  test("ignores cancelled requests, archived listings and parts with no demand or sales; sorts and limits", () => {
    const items = buildStockRecommendations({
      orgId: "dealer-org",
      inventory: [
        inv({ id: "arch", title: "Old sensor", rawPartNumber: "ARCH-1", normalizedPartNumber: "ARCH1", status: "archived" }),
        inv({ id: "idle", title: "Idle part", rawPartNumber: "IDLE-1", normalizedPartNumber: "IDLE1", quantity: 1 }),
      ],
      requests: [
        req({ id: "c", status: "cancelled", title: "Cancelled part", rawPartNumber: "CAN-1", normalizedPartNumber: "CAN1" }),
        req({ id: "low", title: "Old sensor", rawPartNumber: "ARCH-1", normalizedPartNumber: "ARCH1", quantity: 1, urgency: "planned", quotesCount: 2, status: "quoted" }),
        req({ id: "high", title: "Urgent sensor", rawPartNumber: "URG-1", normalizedPartNumber: "URG1", quantity: 2, urgency: "line_down" }),
      ],
      orders: [],
      limit: 1,
    });
    expect(items).toHaveLength(1);
    expect(items[0]!.key).toBe("pn:URG1");
    const all = buildStockRecommendations({
      orgId: "dealer-org",
      inventory: [inv({ id: "arch", title: "Old sensor", rawPartNumber: "ARCH-1", normalizedPartNumber: "ARCH1", status: "archived" })],
      requests: [
        req({ id: "low", title: "Old sensor", rawPartNumber: "ARCH-1", normalizedPartNumber: "ARCH1", quantity: 1, urgency: "planned", quotesCount: 2, status: "quoted" }),
      ],
      orders: [],
    });
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ inventoryItemId: null, listingStatus: "none", availableQuantity: 0 });
  });
});
