/**
 * Order creation + state machine. All stock and status changes happen inside
 * transactions with row locks so two buyers can never get the same last unit.
 *
 * On an unnamed offer (lib/privacy.ts) `placed` is the seller's last look: it now sees who the buyer is
 * and either confirms, which names it to the buyer, or cancels and is never named.
 *
 *   placed ──seller confirms──▶ confirmed ──▶ ready_for_pickup ─┐
 *     │                            │       └─▶ out_for_delivery ─┼─(handover code)─▶ delivered ──buyer/48h──▶ completed
 *     └──────────── cancelled ◀────┘                              │                     └──buyer──▶ disputed ──staff──▶ completed | cancelled
 */
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db, type Tx } from "../db";
import { businessProfile, deliveryEvent, inventoryItem, order, orderDelivery, orderEvent, organization, partRequest, quote, thread } from "../db/schema";
import type { PartySnapshot } from "../db/schema";
import { computeTotals } from "./money";
import { handoverCode, sha256, shortCode } from "./ids";
import { evaluateQuoteSubstitute } from "./bearings";
import { HIDDEN_PARTY, listedPublicly, sellerIsHidden } from "./privacy";
import { AppError, conflict, forbidden, notFound, unprocessable } from "./errors";

type OrderRow = typeof order.$inferSelect;
type Status = OrderRow["status"];
type Side = "buyer" | "seller" | "staff";

export const TRANSITIONS: Record<Status, Partial<Record<Status, Side[]>>> = {
  placed: { confirmed: ["seller"], cancelled: ["buyer", "seller", "staff"] },
  confirmed: { ready_for_pickup: ["seller"], out_for_delivery: ["seller"], cancelled: ["buyer", "seller", "staff"] },
  ready_for_pickup: { delivered: ["seller"], cancelled: ["buyer", "seller", "staff"] },
  out_for_delivery: { delivered: ["seller"], cancelled: ["seller", "staff"] },
  delivered: { completed: ["buyer", "staff"], disputed: ["buyer", "seller"] },
  disputed: { completed: ["staff"], cancelled: ["staff"] },
  completed: { disputed: ["buyer", "seller"] },
  cancelled: {},
};
const TS_FIELD: Partial<Record<Status, keyof OrderRow>> = {
  confirmed: "confirmedAt",
  ready_for_pickup: "readyAt",
  out_for_delivery: "dispatchedAt",
  delivered: "deliveredAt",
  completed: "completedAt",
  cancelled: "cancelledAt",
};
/** Window after delivery in which the buyer may dispute; after it, delivered orders auto-complete. */
export const DISPUTE_WINDOW_H = 48;
export const MAX_HANDOVER_ATTEMPTS = 5;
/** Marks offers closed because the buyer took another one, so they can come back if that order falls through. */
const CHOSE_ANOTHER = "Buyer chose another offer";

function snapshot(p: typeof businessProfile.$inferSelect, name: string): PartySnapshot {
  return {
    organizationId: p.organizationId,
    legalName: p.legalName,
    tradeName: p.tradeName ?? name,
    gstin: p.gstin,
    address: [p.addressLine1, p.addressLine2, p.landmark, p.city, p.district, p.state, p.pincode].filter(Boolean).join(", "),
    stateCode: p.stateCode,
    phone: p.contactPhone,
  };
}

async function profiles(tx: Tx, buyerId: string, sellerId: string) {
  const rows = await tx
    .select({ p: businessProfile, name: organization.name })
    .from(businessProfile)
    .innerJoin(organization, eq(organization.id, businessProfile.organizationId))
    .where(inArray(businessProfile.organizationId, [buyerId, sellerId]));
  const buyer = rows.find((r) => r.p.organizationId === buyerId);
  const seller = rows.find((r) => r.p.organizationId === sellerId);
  if (!buyer || !seller) throw notFound("Business profile");
  if (seller.p.verificationStatus !== "verified") throw new AppError(403, "SELLER_NOT_VERIFIED", "Seller is not verified");
  if (!["verified", "pending"].includes(buyer.p.verificationStatus)) {
    throw new AppError(403, "BUYER_NOT_VERIFIED", "Submit your business for verification before placing orders");
  }
  return { buyer, seller };
}

async function reserve(tx: Tx, itemId: string, sellerId: string, qty: number) {
  const r = await tx
    .update(inventoryItem)
    .set({ reservedQuantity: sql`${inventoryItem.reservedQuantity} + ${qty}` })
    .where(
      and(
        eq(inventoryItem.id, itemId),
        eq(inventoryItem.organizationId, sellerId),
        eq(inventoryItem.status, "active"),
        sql`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity} >= ${qty}`,
      ),
    )
    .returning({ id: inventoryItem.id });
  if (!r.length) throw conflict("Not enough stock available any more");
}

/** Buyer accepts a supplier's quote → order. */
export async function acceptQuote(input: { quoteId: string; buyerOrgId: string; userId: string; buyerPoNumber?: string; deliveryAddress?: string }) {
  return db.transaction(async (tx) => {
    const [q] = await tx.select().from(quote).where(eq(quote.id, input.quoteId)).for("update");
    if (!q) throw notFound("Quote");
    const [req] = await tx.select().from(partRequest).where(eq(partRequest.id, q.requestId)).for("update");
    if (!req || req.organizationId !== input.buyerOrgId) throw notFound("Quote");
    if (q.status !== "submitted") throw conflict(`Quote is ${q.status}`);
    if (q.validUntil.getTime() < Date.now()) throw conflict("Quote has expired");
    if (!["open", "quoted"].includes(req.status)) throw conflict(`Request is ${req.status}`);

    // V4: substitute / equivalent quotes need a technician's approval before money is committed.
    const substitute = evaluateQuoteSubstitute({ request: req, quote: q });
    if (substitute.requiresApproval && !q.substituteApprovedAt) {
      throw new AppError(
        409,
        "TECHNICIAN_APPROVAL_REQUIRED",
        "A technician must approve this substitute before ordering",
      );
    }

    const { buyer, seller } = await profiles(tx, input.buyerOrgId, q.organizationId);
    if (q.inventoryItemId) await reserve(tx, q.inventoryItemId, q.organizationId, q.quantity);

    const totals = computeTotals({
      quantity: q.quantity,
      unitPricePaise: q.unitPricePaise,
      gstRatePercent: Number(q.gstRatePercent),
      deliveryFeePaise: q.deliveryFeePaise,
      sellerStateCode: seller.p.stateCode,
      buyerStateCode: buyer.p.stateCode,
    });
    const code = handoverCode();
    const [o] = await tx
      .insert(order)
      .values({
        code: shortCode("ORD", 7),
        buyerOrganizationId: input.buyerOrgId,
        sellerOrganizationId: q.organizationId,
        requestId: req.id,
        quoteId: q.id,
        inventoryItemId: q.inventoryItemId,
        placedByUserId: input.userId,
        fulfilmentMode: q.fulfilmentMode,
        quantity: q.quantity,
        unit: req.unit,
        unitPricePaise: q.unitPricePaise,
        gstRatePercent: q.gstRatePercent,
        ...totals,
        paymentTerms: q.paymentTerms,
        sellerHidden: q.sellerHidden,
        buyerPoNumber: input.buyerPoNumber,
        buyerSnapshot: snapshot(buyer.p, buyer.name),
        sellerSnapshot: snapshot(seller.p, seller.name),
        partSnapshot: {
          description: q.partDescription,
          partNumber: q.partNumber,
          brand: q.brandText,
          condition: q.condition,
          hsnCode: q.hsnCode,
          isEquivalent: q.isEquivalent,
        },
        substituteApproval:
          substitute.requiresApproval && q.substituteApprovedAt
            ? {
                approvedByUserId: q.substituteApprovedByUserId,
                approvedByName: q.substituteApprovedByName ?? "Technician",
                approverRole: q.substituteApproverRole ?? "",
                approvedAt: q.substituteApprovedAt.toISOString(),
                note: q.substituteApprovalNote ?? null,
              }
            : null,
        deliveryAddress: input.deliveryAddress ?? snapshot(buyer.p, buyer.name).address,
        deliveryLat: req.lat,
        deliveryLng: req.lng,
        handoverCodeHash: sha256(code),
        expectedAt: new Date(Date.now() + q.etaMinutes * 60_000),
      })
      .returning();
    await tx.update(quote).set({ status: "accepted" }).where(eq(quote.id, q.id));
    await tx.insert(orderEvent).values({ orderId: o!.id, actorUserId: input.userId, actorOrganizationId: input.buyerOrgId, toStatus: "placed", note: `Accepted quote ${q.id}` });

    // If the request's quantity is now fully covered, close it and decline the remaining quotes.
    const [{ ordered } = { ordered: 0 }] = await tx
      .select({ ordered: sql<number>`coalesce(sum(${order.quantity}), 0)::int` })
      .from(order)
      .where(and(eq(order.requestId, req.id), ne(order.status, "cancelled")));
    if (ordered >= req.quantity) {
      await tx.update(partRequest).set({ status: "ordered" }).where(eq(partRequest.id, req.id));
      await tx
        .update(quote)
        .set({ status: "rejected", rejectionReason: CHOSE_ANOTHER })
        .where(and(eq(quote.requestId, req.id), eq(quote.status, "submitted")));
    }
    await tx.update(thread).set({ orderId: o!.id }).where(and(eq(thread.requestId, req.id), eq(thread.sellerOrganizationId, q.organizationId)));
    return { order: o!, handoverCode: code };
  });
}

/** Buy straight from a priced listing (no request). */
export async function buyListing(input: {
  inventoryItemId: string;
  buyerOrgId: string;
  userId: string;
  quantity: number;
  fulfilmentMode: "pickup" | "seller_delivery" | "third_party_courier";
  buyerPoNumber?: string;
  deliveryAddress?: string;
}) {
  return db.transaction(async (tx) => {
    const [it] = await tx.select().from(inventoryItem).where(and(eq(inventoryItem.id, input.inventoryItemId), listedPublicly)).for("update");
    if (!it || it.status !== "active") throw notFound("Listing");
    if (it.organizationId === input.buyerOrgId) throw unprocessable("You can't buy from your own business");
    if (it.unitPricePaise === null) throw unprocessable("This listing is price-on-request; post a request instead");
    if (input.quantity < it.minOrderQuantity) throw unprocessable(`Minimum order is ${it.minOrderQuantity}`);
    const { buyer, seller } = await profiles(tx, input.buyerOrgId, it.organizationId);
    if (input.fulfilmentMode === "seller_delivery" && !seller.p.offersDelivery) throw unprocessable("This seller does not deliver");
    await reserve(tx, it.id, it.organizationId, input.quantity);
    const totals = computeTotals({
      quantity: input.quantity,
      unitPricePaise: it.unitPricePaise,
      gstRatePercent: Number(it.gstRatePercent),
      deliveryFeePaise: 0,
      sellerStateCode: seller.p.stateCode,
      buyerStateCode: buyer.p.stateCode,
    });
    const code = handoverCode();
    const [o] = await tx
      .insert(order)
      .values({
        code: shortCode("ORD", 7),
        buyerOrganizationId: input.buyerOrgId,
        sellerOrganizationId: it.organizationId,
        inventoryItemId: it.id,
        placedByUserId: input.userId,
        fulfilmentMode: input.fulfilmentMode,
        quantity: input.quantity,
        unit: it.unit,
        unitPricePaise: it.unitPricePaise,
        gstRatePercent: it.gstRatePercent,
        ...totals,
        paymentTerms: seller.p.defaultPaymentTerms,
        buyerPoNumber: input.buyerPoNumber,
        buyerSnapshot: snapshot(buyer.p, buyer.name),
        sellerSnapshot: snapshot(seller.p, seller.name),
        partSnapshot: { description: it.title, partNumber: it.rawPartNumber, brand: it.brandText, condition: it.condition, hsnCode: it.hsnCode, isEquivalent: false },
        deliveryAddress: input.deliveryAddress ?? snapshot(buyer.p, buyer.name).address,
        deliveryLat: buyer.p.lat,
        deliveryLng: buyer.p.lng,
        handoverCodeHash: sha256(code),
      })
      .returning();
    await tx.insert(orderEvent).values({ orderId: o!.id, actorUserId: input.userId, actorOrganizationId: input.buyerOrgId, toStatus: "placed", note: "Direct purchase from listing" });
    return { order: o!, handoverCode: code };
  });
}

export function sideOf(o: OrderRow, orgId: string): "buyer" | "seller" | null {
  if (o.buyerOrganizationId === orgId) return "buyer";
  if (o.sellerOrganizationId === orgId) return "seller";
  return null;
}

/** An order as one of its parties may see it. `sellerHidden` tells both sides the seller hasn't been named yet. */
export function presentOrder(o: OrderRow, orgId: string) {
  const { handoverCodeHash, handoverAttempts, ...rest } = o;
  const side = sideOf(o, orgId);
  const sellerHidden = sellerIsHidden(o);
  if (!sellerHidden || side === "seller") return { ...rest, side, sellerHidden };
  return {
    ...rest,
    side,
    sellerHidden,
    sellerOrganizationId: null,
    sellerSnapshot: HIDDEN_PARTY,
    inventoryItemId: null,
    invoiceMediaId: null,
    cancelledByOrganizationId: o.cancelledByOrganizationId === orgId ? orgId : null,
  };
}

/** Apply a status transition with all its side effects (stock, counters, request status). */
export async function transition(input: {
  orderId: string;
  to: Status;
  side: Side;
  actorUserId: string | null;
  actorOrgId: string | null;
  note?: string;
  handoverCode?: string;
}) {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(order).where(eq(order.id, input.orderId)).for("update");
    if (!o) throw notFound("Order");
    const allowed = TRANSITIONS[o.status][input.to];
    if (!allowed) throw conflict(`Can't move an order from ${o.status} to ${input.to}`);
    if (!allowed.includes(input.side)) throw forbidden(`Only the ${allowed.join(" or ")} can do this`);

    if (input.to === "delivered") {
      if (o.handoverAttempts >= MAX_HANDOVER_ATTEMPTS) throw new AppError(423, "HANDOVER_LOCKED", "Too many wrong codes. Ask the buyer to generate a new code.");
      if (!input.handoverCode || sha256(input.handoverCode) !== o.handoverCodeHash) {
        await tx.update(order).set({ handoverAttempts: sql`${order.handoverAttempts} + 1` }).where(eq(order.id, o.id));
        throw unprocessable("Handover code is incorrect");
      }
    }
    if ((input.to === "disputed" || input.to === "cancelled") && input.side !== "staff" && !input.note?.trim()) {
      throw unprocessable("Please give a reason");
    }
    if (input.to === "disputed" && o.status === "completed") {
      const since = o.deliveredAt ? Date.now() - o.deliveredAt.getTime() : Infinity;
      if (since > 7 * 24 * 3600_000) throw conflict("Disputes can be raised up to 7 days after delivery");
    }

    const patch: Partial<typeof order.$inferInsert> = { status: input.to };
    const ts = TS_FIELD[input.to];
    if (ts) (patch as any)[ts] = new Date();
    if (input.to === "cancelled") {
      patch.cancelReason = input.note;
      patch.cancelledByOrganizationId = input.actorOrgId;
    }
    await tx.update(order).set(patch).where(eq(order.id, o.id));
    await tx.insert(orderEvent).values({ orderId: o.id, actorUserId: input.actorUserId, actorOrganizationId: input.actorOrgId, fromStatus: o.status, toStatus: input.to, note: input.note });

    // ---- rider delivery sync: delivered/cancelled order closes its delivery and timeline
    if (input.to === "delivered" || input.to === "cancelled") {
      const next = input.to === "delivered" ? "delivered" : "cancelled";
      const closed = await tx
        .update(orderDelivery)
        .set(next === "delivered" ? { status: "delivered", deliveredAt: new Date() } : { status: "cancelled", cancelledAt: new Date() })
        .where(and(eq(orderDelivery.orderId, o.id), inArray(orderDelivery.status, ["booked", "picked_up", "in_transit"])))
        .returning({ id: orderDelivery.id });
      if (closed.length) {
        await tx.insert(deliveryEvent).values({ deliveryId: closed[0]!.id, status: next, note: input.note ?? null });
      }
    }

    // ---- stock effects
    if (o.inventoryItemId) {
      const wasReserved = ["placed", "confirmed", "ready_for_pickup", "out_for_delivery"].includes(o.status);
      if (input.to === "cancelled" && wasReserved) {
        await tx
          .update(inventoryItem)
          .set({ reservedQuantity: sql`greatest(${inventoryItem.reservedQuantity} - ${o.quantity}, 0)` })
          .where(eq(inventoryItem.id, o.inventoryItemId));
      }
      if (input.to === "delivered") {
        // Stock physically left the shelf.
        await tx
          .update(inventoryItem)
          .set({
            quantity: sql`greatest(${inventoryItem.quantity} - ${o.quantity}, 0)`,
            reservedQuantity: sql`greatest(${inventoryItem.reservedQuantity} - ${o.quantity}, 0)`,
            status: sql`case when ${inventoryItem.quantity} - ${o.quantity} <= 0 then 'out_of_stock'::inventory_status else ${inventoryItem.status} end`,
          })
          .where(eq(inventoryItem.id, o.inventoryItemId));
      }
    }

    // ---- reputation + request effects
    if (input.to === "completed" && o.status !== "disputed") {
      await tx
        .update(businessProfile)
        .set({ ordersCompleted: sql`${businessProfile.ordersCompleted} + 1` })
        .where(inArray(businessProfile.organizationId, [o.buyerOrganizationId, o.sellerOrganizationId]));
    }
    if (input.to === "cancelled" && input.side === "seller") {
      await tx
        .update(businessProfile)
        .set({ ordersCancelledBySelf: sql`${businessProfile.ordersCancelledBySelf} + 1` })
        .where(eq(businessProfile.organizationId, o.sellerOrganizationId));
    }
    if (o.requestId) {
      if (input.to === "delivered" || input.to === "completed") {
        await tx.update(partRequest).set({ status: "fulfilled" }).where(and(eq(partRequest.id, o.requestId), eq(partRequest.status, "ordered")));
      }
      if (input.to === "cancelled") {
        // The offer behind this order is spent; don't leave it on the buyer's list as "accepted".
        if (o.quoteId) {
          const bySeller = input.side === "seller";
          await tx
            .update(quote)
            .set({ status: bySeller ? "withdrawn" : "rejected", rejectionReason: bySeller ? "Seller declined the order" : "Order cancelled" })
            .where(eq(quote.id, o.quoteId));
        }
        // Re-open the request so other suppliers' offers can still be used.
        const reopened = await tx
          .update(partRequest)
          .set({ status: sql`case when ${partRequest.quotesCount} > 0 then 'quoted'::request_status else 'open'::request_status end` })
          .where(and(eq(partRequest.id, o.requestId), inArray(partRequest.status, ["ordered", "fulfilled"]), sql`${partRequest.expiresAt} > now()`))
          .returning({ id: partRequest.id });
        // Accepting this offer closed the others. A stopped line can't start over because one seller backed out.
        if (reopened.length) {
          await tx
            .update(quote)
            .set({ status: "submitted", rejectionReason: null })
            .where(and(eq(quote.requestId, o.requestId), eq(quote.status, "rejected"), eq(quote.rejectionReason, CHOSE_ANOTHER), sql`${quote.validUntil} > now()`));
        }
      }
    }
    const [fresh] = await tx.select().from(order).where(eq(order.id, o.id));
    return { before: o, after: fresh! };
  });
}

/** Buyer regenerates the handover code (e.g. lost it, or too many wrong attempts). */
export async function regenerateHandoverCode(orderId: string, buyerOrgId: string) {
  const code = handoverCode();
  const r = await db
    .update(order)
    .set({ handoverCodeHash: sha256(code), handoverAttempts: 0 })
    .where(and(eq(order.id, orderId), eq(order.buyerOrganizationId, buyerOrgId), inArray(order.status, ["placed", "confirmed", "ready_for_pickup", "out_for_delivery"])))
    .returning({ id: order.id });
  if (!r.length) throw conflict("Handover code can only be regenerated for active orders");
  return code;
}
