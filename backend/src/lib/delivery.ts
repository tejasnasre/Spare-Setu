/**
 * Delivery rider booking + live tracking helpers (V4 Later: delivery).
 *
 * A delivery is one row per order. The `trackingToken` is a capability token
 * that lets the rider share their live location from a plain browser page
 * (GET /track/:token) without installing the app or signing in.
 */
import { eq } from "drizzle-orm";
import { db } from "../db";
import { deliveryEvent, orderDelivery, type order } from "../db/schema";
import { env } from "../config/env";
import { haversineKm } from "./geo";
import { conflict, notFound, unprocessable } from "./errors";

type DeliveryRow = typeof orderDelivery.$inferSelect;
type OrderGeo = Pick<typeof order.$inferSelect, "deliveryLat" | "deliveryLng" | "deliveryAddress">;

export const DELIVERY_RANK: Record<DeliveryRow["status"], number> = {
  booked: 0,
  picked_up: 1,
  in_transit: 2,
  delivered: 3,
  cancelled: 3,
};

export const DELIVERY_OPEN = ["booked", "picked_up", "in_transit"] as const;

/** 128-bit URL-safe token for the public tracking link. */
export function newTrackingToken(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

/** Public tracking URL (API origin + /track/:token). */
export function trackingUrl(token: string): string {
  return `${env.authUrl.replace(/\/$/, "")}/track/${token}`;
}

export type PresentDelivery = ReturnType<typeof presentDelivery>;

/** Party-facing delivery object (order detail screens); includes the shareable tracking URL. */
export function presentDelivery(d: DeliveryRow, order: OrderGeo) {
  const dropLat = d.dropLat ?? order.deliveryLat;
  const dropLng = d.dropLng ?? order.deliveryLng;
  const distanceRemainingKm =
    d.currentLat != null && d.currentLng != null && dropLat != null && dropLng != null
      ? Math.round(haversineKm(d.currentLat, d.currentLng, dropLat, dropLng) * 10) / 10
      : null;
  return {
    id: d.id,
    orderId: d.orderId,
    status: d.status,
    riderName: d.riderName,
    riderPhone: d.riderPhone,
    vehicleNumber: d.vehicleNumber,
    pickupLabel: d.pickupLabel,
    pickupLat: d.pickupLat,
    pickupLng: d.pickupLng,
    dropLabel: d.dropLabel ?? order.deliveryAddress,
    dropLat,
    dropLng,
    currentLat: d.currentLat,
    currentLng: d.currentLng,
    lastLocationAt: d.lastLocationAt,
    locationNote: d.locationNote,
    distanceRemainingKm,
    trackingToken: d.trackingToken,
    trackingUrl: trackingUrl(d.trackingToken),
    bookedByUserId: d.bookedByUserId,
    startedAt: d.startedAt,
    deliveredAt: d.deliveredAt,
    cancelledAt: d.cancelledAt,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

/** Public projection for GET /v1/track/:token — no internal tokens or user ids. */
export function publicDelivery(d: DeliveryRow, order: OrderGeo) {
  const dropLat = d.dropLat ?? order.deliveryLat;
  const dropLng = d.dropLng ?? order.deliveryLng;
  const distanceRemainingKm =
    d.currentLat != null && d.currentLng != null && dropLat != null && dropLng != null
      ? Math.round(haversineKm(d.currentLat, d.currentLng, dropLat, dropLng) * 10) / 10
      : null;
  return {
    status: d.status,
    riderName: d.riderName,
    riderPhone: d.riderPhone,
    vehicleNumber: d.vehicleNumber,
    pickupLabel: d.pickupLabel,
    pickupLat: d.pickupLat,
    pickupLng: d.pickupLng,
    dropLabel: d.dropLabel ?? order.deliveryAddress,
    dropLat,
    dropLng,
    currentLat: d.currentLat,
    currentLng: d.currentLng,
    lastLocationAt: d.lastLocationAt,
    locationNote: d.locationNote,
    distanceRemainingKm,
    startedAt: d.startedAt,
    deliveredAt: d.deliveredAt,
    cancelledAt: d.cancelledAt,
    bookedAt: d.createdAt,
  };
}

/**
 * Apply a rider location ping and/or forward status change. Used by both the
 * seller endpoint and the tokenized rider page.
 */
export async function updateDeliveryProgress(
  deliveryId: string,
  input: { lat?: number; lng?: number; status?: "picked_up" | "in_transit"; note?: string },
) {
  const hasLat = input.lat !== undefined;
  const hasLng = input.lng !== undefined;
  if (hasLat !== hasLng) throw unprocessable("Send both lat and lng, or neither");
  if (!hasLat && !input.status) throw unprocessable("Send a location or a delivery status");
  return db.transaction(async (tx) => {
    const [d] = await tx.select().from(orderDelivery).where(eq(orderDelivery.id, deliveryId)).for("update");
    if (!d) throw notFound("Delivery");
    if (d.status === "delivered" || d.status === "cancelled") throw conflict("Delivery is closed");
    const now = new Date();
    const patch: Partial<typeof orderDelivery.$inferInsert> = {};
    if (hasLat && hasLng) {
      patch.currentLat = input.lat;
      patch.currentLng = input.lng;
      patch.lastLocationAt = now;
      patch.locationNote = input.note?.trim() || null;
    }
    let statusChanged = false;
    if (input.status && input.status !== d.status) {
      if (DELIVERY_RANK[input.status] < DELIVERY_RANK[d.status]) throw conflict(`Delivery is already ${d.status}`);
      patch.status = input.status;
      if (!d.startedAt) patch.startedAt = now;
      statusChanged = true;
    }
    const [updated] = await tx.update(orderDelivery).set(patch).where(eq(orderDelivery.id, d.id)).returning();
    if (statusChanged && input.status) {
      await tx
        .insert(deliveryEvent)
        .values({ deliveryId: d.id, status: input.status, lat: input.lat ?? null, lng: input.lng ?? null, note: input.note?.trim() || null });
    }
    return updated!;
  });
}
