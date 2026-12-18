import { describe, expect, test } from "bun:test";
import { newTrackingToken, presentDelivery, publicDelivery, trackingUrl } from "../src/lib/delivery";

const baseDelivery = {
  id: "dlv-1",
  orderId: "ord-1",
  status: "in_transit" as const,
  riderName: "Raju Yadav",
  riderPhone: "+919876543210",
  vehicleNumber: "MH31 AB 1234",
  trackingToken: "a".repeat(32),
  pickupLabel: "Hingna Bearing House",
  pickupLat: 21.11,
  pickupLng: 78.99,
  dropLabel: "Plot 12, MIDC Hingna, Nagpur",
  dropLat: 21.1015,
  dropLng: 78.9806,
  currentLat: 21.106,
  currentLng: 78.983,
  lastLocationAt: new Date("2026-12-18T10:00:00Z"),
  locationNote: null,
  bookedByUserId: "user-1",
  startedAt: new Date("2026-12-18T09:55:00Z"),
  deliveredAt: null,
  cancelledAt: null,
  createdAt: new Date("2026-12-18T09:50:00Z"),
  updatedAt: new Date("2026-12-18T10:00:00Z"),
};
const baseOrder = { deliveryLat: 21.1015, deliveryLng: 78.9806, deliveryAddress: "Plot 12, MIDC Hingna, Nagpur" };

describe("delivery tracking helpers", () => {
  test("generates opaque URL-safe tokens and public tracking URLs", () => {
    const t = newTrackingToken();
    expect(t).toHaveLength(32);
    expect(t).toMatch(/^[a-f0-9]+$/);
    expect(newTrackingToken()).not.toBe(t);
    expect(trackingUrl(t)).toMatch(new RegExp(`/track/${t}$`));
  });

  test("party view includes shareable token/URL and live distance remaining", () => {
    const p = presentDelivery(baseDelivery, baseOrder);
    expect(p.trackingToken).toBe("a".repeat(32));
    expect(p.trackingUrl).toContain(`/track/${"a".repeat(32)}`);
    expect(p.distanceRemainingKm).toBeGreaterThan(0);
    expect(p.distanceRemainingKm).toBeLessThan(1);
    expect(p.dropLabel).toContain("MIDC Hingna");
  });

  test("public view never exposes internal ids or tracking token", () => {
    const pub = publicDelivery(baseDelivery, baseOrder);
    expect("trackingToken" in pub).toBe(false);
    expect("bookedByUserId" in pub).toBe(false);
    expect("id" in pub).toBe(false);
    expect(pub).toMatchObject({ status: "in_transit", riderName: "Raju Yadav", riderPhone: "+919876543210" });
    expect(pub.bookedAt).toEqual(baseDelivery.createdAt);
  });

  test("distance is null until the rider shares a location", () => {
    const pub = publicDelivery({ ...baseDelivery, currentLat: null, currentLng: null, lastLocationAt: null }, baseOrder);
    expect(pub.distanceRemainingKm).toBeNull();
  });
});
