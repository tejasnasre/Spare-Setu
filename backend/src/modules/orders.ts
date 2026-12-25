import { Elysia, t } from "elysia";
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "../db";
import { businessProfile, dispute, mediaAsset, order, orderDelivery, orderEvent, review } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { buyListing, presentOrder, regenerateHandoverCode, sideOf, transition } from "../lib/orders";
import { assertUnnamed, sellerIsHidden } from "../lib/privacy";
import { roleAllows } from "../lib/permissions";
import { notifyOrg } from "../lib/notify";
import { orderPlacedSms } from "../lib/sms";
import { presentDelivery } from "../lib/delivery";
import { isPaymentsEnabled } from "../lib/payments";
import { audit } from "../lib/audit";
import { env } from "../config/env";
import { conflict, forbidden, notFound, unprocessable } from "../lib/errors";
import { FulfilmentT, Id, Pagination, ShortText, page, oneOf } from "./_shared";

type OrderRow = typeof order.$inferSelect;
const ACTIVE = ["placed", "confirmed", "ready_for_pickup", "out_for_delivery", "delivered", "disputed"] as const;

async function loadMine(id: string, orgId: string) {
  const [o] = await db.select().from(order).where(and(eq(order.id, id), or(eq(order.buyerOrganizationId, orgId), eq(order.sellerOrganizationId, orgId))));
  if (!o) throw notFound("Order");
  return o;
}

const STATUS_COPY: Record<string, string> = {
  confirmed: "Seller confirmed your order",
  ready_for_pickup: "Your part is ready for pickup",
  out_for_delivery: "Your part is on the way",
  delivered: "Part handed over",
  completed: "Order completed",
  cancelled: "Order cancelled",
  disputed: "A dispute was raised",
};

function notifySellerOfOrder(o: OrderRow) {
  void notifyOrg(o.sellerOrganizationId, { order: ["fulfil"] }, {
    type: "order.placed",
    title: `🎉 Order ${o.code} placed`,
    body: `${o.quantity} × ${o.partSnapshot.description} — confirm it now`,
    data: { orderId: o.id },
    email: { subject: `New order ${o.code} on Spare Setu`, ctaUrl: `${env.appUrl.replace(/\/$/, "")}/orders/${o.id}`, ctaLabel: "Confirm order" },
    sms: {
      text: orderPlacedSms({
        code: o.code,
        quantity: o.quantity,
        description: o.partSnapshot.description,
        orderId: o.id,
        appUrl: env.appUrl,
      }),
      tag: "order_placed",
    },
  });
}

export const ordersModule = new Elysia({ prefix: "/v1/orders", tags: ["Orders"] })
  .use(http)
  .use(context)
  .get(
    "/",
    async ({ query, biz }) => {
      const limit = query.limit ?? 20;
      const side = query.side ?? "any";
      const rows = await db
        .select()
        .from(order)
        .where(
          and(
            side === "buyer"
              ? eq(order.buyerOrganizationId, biz.id)
              : side === "seller"
                ? eq(order.sellerOrganizationId, biz.id)
                : or(eq(order.buyerOrganizationId, biz.id), eq(order.sellerOrganizationId, biz.id)),
            query.active ? inArray(order.status, [...ACTIVE]) : undefined,
            query.status ? eq(order.status, query.status) : undefined,
            query.cursor ? lt(order.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(order.id))
        .limit(limit + 1);
      return page(rows.map((o) => presentOrder(o, biz.id)), limit);
    },
    {
      business: { can: { order: ["read"] } },
      query: t.Object({
        ...Pagination.properties,
        side: t.Optional(oneOf(["buyer", "seller", "any"])),
        active: t.Optional(t.BooleanString()),
        status: t.Optional(oneOf(["placed", "confirmed", "ready_for_pickup", "out_for_delivery", "delivered", "completed", "cancelled", "disputed"])),
      }),
    },
  )

  /** Buy now from a priced listing found via search. */
  .post(
    "/",
    async ({ body, biz, user, ip, set }) => {
      const { order: o, handoverCode } = await buyListing({ ...body, buyerOrgId: biz.id, userId: user.id });
      notifySellerOfOrder(o);
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "order.placed", entityType: "order", entityId: o.id, ip, meta: { direct: true } });
      set.status = 201;
      return { order: presentOrder(o, biz.id), handoverCode };
    },
    {
      business: { can: { purchase: ["place_order"] } },
      rateLimit: { max: 30, windowSec: 600, scope: "order.create" },
      body: t.Object({
        inventoryItemId: Id,
        quantity: t.Integer({ minimum: 1, maximum: 100000 }),
        fulfilmentMode: FulfilmentT,
        buyerPoNumber: t.Optional(t.String({ maxLength: 60 })),
        deliveryAddress: t.Optional(t.String({ maxLength: 400 })),
      }),
    },
  )

  /**
   * Check out a cart: one order per line (orders are single-listing). Each line is its own
   * transaction, so one sold-out line doesn't block the rest; failures come back per line.
   */
  .post(
    "/checkout",
    async ({ body, biz, user, ip, set }) => {
      const placed: { inventoryItemId: string; order: ReturnType<typeof presentOrder>; handoverCode: string }[] = [];
      const failed: { inventoryItemId: string; error: string }[] = [];
      for (const line of body.lines) {
        try {
          const { order: o, handoverCode } = await buyListing({
            ...line,
            buyerOrgId: biz.id,
            userId: user.id,
            buyerPoNumber: body.buyerPoNumber,
            deliveryAddress: body.deliveryAddress,
          });
          notifySellerOfOrder(o);
          placed.push({ inventoryItemId: line.inventoryItemId, order: presentOrder(o, biz.id), handoverCode });
        } catch (e) {
          failed.push({ inventoryItemId: line.inventoryItemId, error: e instanceof Error ? e.message : "Could not place order" });
        }
      }
      if (placed.length) {
        await audit({ actorUserId: user.id, organizationId: biz.id, action: "order.checkout", entityType: "order", entityId: placed[0]!.order.id, ip, meta: { orderIds: placed.map((p) => p.order.id), failed: failed.length } });
      }
      set.status = placed.length ? 201 : 422;
      return { placed, failed };
    },
    {
      business: { can: { purchase: ["place_order"] } },
      rateLimit: { max: 10, windowSec: 600, scope: "order.checkout" },
      body: t.Object({
        lines: t.Array(
          t.Object({ inventoryItemId: Id, quantity: t.Integer({ minimum: 1, maximum: 100000 }), fulfilmentMode: FulfilmentT }),
          { minItems: 1, maxItems: 30 },
        ),
        buyerPoNumber: t.Optional(t.String({ maxLength: 60 })),
        deliveryAddress: t.Optional(t.String({ maxLength: 400 })),
      }),
    },
  )

  .get(
    "/:id",
    async ({ params, biz }) => {
      const o = await loadMine(params.id, biz.id);
      const [events, reviews, disputes, delivery] = await Promise.all([
        db.select().from(orderEvent).where(eq(orderEvent.orderId, o.id)).orderBy(orderEvent.createdAt),
        db.select().from(review).where(eq(review.orderId, o.id)),
        db.select().from(dispute).where(eq(dispute.orderId, o.id)),
        db.select().from(orderDelivery).where(eq(orderDelivery.orderId, o.id)).then((rows) => rows[0] ?? null),
      ]);
      const shown = presentOrder(o, biz.id);
      return {
        order: shown,
        // Contact details come from the legal snapshots — visible only to the two parties.
        counterparty: shown.side === "buyer" ? shown.sellerSnapshot : shown.buyerSnapshot,
        delivery: delivery ? presentDelivery(delivery, o) : null,
        events: shown.side === "buyer" && shown.sellerHidden ? events.map((e) => (e.actorOrganizationId === biz.id ? e : { ...e, actorUserId: null, actorOrganizationId: null })) : events,
        reviews,
        disputes,
        canReview: o.status === "completed" && !reviews.some((r) => r.reviewerOrganizationId === biz.id),
        onlinePaymentsEnabled: isPaymentsEnabled(),
      };
    },
    { business: { can: { order: ["read"] } }, params: t.Object({ id: Id }) },
  )

  /** Generic status change. Handover to `delivered` requires the buyer's 6-digit code. */
  .post(
    "/:id/status",
    async ({ params, body, biz, user, ip }) => {
      const o = await loadMine(params.id, biz.id);
      const side = sideOf(o, biz.id)!;
      const unnamed = sellerIsHidden(o);
      const needs =
        body.status === "completed"
          ? { order: ["receive"] as const }
          : body.status === "cancelled"
            ? { order: ["cancel"] as const }
            : // Confirming a hidden order gives the business's name away, so it takes someone who could also have declined.
              { order: unnamed ? (["fulfil", "cancel"] as const) : (["fulfil"] as const) };
      if (!roleAllows(biz.role, needs as never)) throw forbidden(`Your role (${biz.role}) can't do this`);
      if (unnamed && side === "seller" && body.status !== "confirmed") assertUnnamed(biz.profile, { note: body.note });

      const { after } = await transition({ orderId: o.id, to: body.status, side, actorUserId: user.id, actorOrgId: biz.id, note: body.note, handoverCode: body.handoverCode });
      const other = side === "buyer" ? o.sellerOrganizationId : o.buyerOrganizationId;
      void notifyOrg(other, { order: ["read"] }, {
        type: "order.status",
        title: `${o.code}: ${STATUS_COPY[body.status] ?? body.status}`,
        body:
          unnamed && body.status === "confirmed"
            ? `${o.sellerSnapshot.tradeName ?? o.sellerSnapshot.legalName} has your part. Their address and phone are in the order.`
            : (body.note ?? o.partSnapshot.description),
        data: { orderId: o.id, status: body.status },
      });
      await audit({ actorUserId: user.id, organizationId: biz.id, action: `order.${body.status}`, entityType: "order", entityId: o.id, ip });
      return presentOrder(after, biz.id);
    },
    {
      business: true,
      rateLimit: { max: 30, windowSec: 300, scope: "order.status" },
      params: t.Object({ id: Id }),
      body: t.Object({
        status: oneOf(["confirmed", "ready_for_pickup", "out_for_delivery", "delivered", "completed", "cancelled"]),
        note: t.Optional(t.String({ maxLength: 500 })),
        handoverCode: t.Optional(t.String({ pattern: "^[0-9]{6}$" })),
      }),
    },
  )

  .post(
    "/:id/handover-code",
    async ({ params, biz }) => ({ handoverCode: await regenerateHandoverCode(params.id, biz.id) }),
    { business: { can: { order: ["receive"] } }, rateLimit: { max: 5, windowSec: 3600, scope: "order.code" }, params: t.Object({ id: Id }) },
  )

  /** Seller attaches its GST tax invoice (the platform does not issue invoices). */
  .post(
    "/:id/invoice",
    async ({ params, body, biz }) => {
      const o = await loadMine(params.id, biz.id);
      if (sideOf(o, biz.id) !== "seller") throw forbidden("Only the seller attaches the invoice");
      if (o.status === "cancelled") throw conflict("Order is cancelled");
      if (sellerIsHidden(o)) throw conflict("Confirm the order first. The invoice carries your name.");
      const [m] = await db.select().from(mediaAsset).where(and(eq(mediaAsset.id, body.mediaId), eq(mediaAsset.organizationId, biz.id), eq(mediaAsset.purpose, "invoice")));
      if (!m) throw notFound("Invoice file");
      const [u] = await db.update(order).set({ invoiceMediaId: m.id, sellerInvoiceNumber: body.invoiceNumber }).where(eq(order.id, o.id)).returning();
      return presentOrder(u!, biz.id);
    },
    {
      business: { can: { order: ["fulfil"] } },
      params: t.Object({ id: Id }),
      body: t.Object({ mediaId: Id, invoiceNumber: t.String({ minLength: 1, maxLength: 16, pattern: "^[A-Za-z0-9/-]+$" }) }),
    },
  )

  /** Payment happens offline in the MVP (cash/UPI/credit); the seller records receipt. */
  .post(
    "/:id/payment",
    async ({ params, body, biz, user }) => {
      const o = await loadMine(params.id, biz.id);
      if (sideOf(o, biz.id) !== "seller") throw forbidden("Only the seller records payment received");
      const [u] = await db.update(order).set({ paymentStatus: body.paymentStatus }).where(eq(order.id, o.id)).returning();
      await db.insert(orderEvent).values({ orderId: o.id, actorUserId: user.id, actorOrganizationId: biz.id, fromStatus: o.status, toStatus: o.status, note: `Payment marked ${body.paymentStatus}${body.reference ? ` (ref ${body.reference})` : ""}` });
      return presentOrder(u!, biz.id);
    },
    {
      business: { can: { order: ["fulfil"] } },
      params: t.Object({ id: Id }),
      body: t.Object({ paymentStatus: oneOf(["unpaid", "partially_paid", "paid"]), reference: t.Optional(t.String({ maxLength: 60 })) }),
    },
  )

  .post(
    "/:id/reviews",
    async ({ params, body, biz, user, set }) => {
      const o = await loadMine(params.id, biz.id);
      if (o.status !== "completed") throw conflict("You can review after the order is completed");
      const reviewee = sideOf(o, biz.id) === "buyer" ? o.sellerOrganizationId : o.buyerOrganizationId;
      const [r] = await db
        .insert(review)
        .values({ orderId: o.id, reviewerOrganizationId: biz.id, revieweeOrganizationId: reviewee, reviewerUserId: user.id, ...body })
        .returning();
      // Recompute the aggregate from source rows (no drift).
      await db
        .update(businessProfile)
        .set({
          ratingAvg: sql`(select coalesce(round(avg(rating)::numeric, 2), 0) from review where reviewee_organization_id = ${reviewee})`,
          ratingCount: sql`(select count(*)::int from review where reviewee_organization_id = ${reviewee})`,
        })
        .where(eq(businessProfile.organizationId, reviewee));
      set.status = 201;
      return r;
    },
    {
      business: { can: { review: ["create"] } },
      params: t.Object({ id: Id }),
      body: t.Object({
        rating: t.Integer({ minimum: 1, maximum: 5 }),
        partAsDescribed: t.Optional(t.Boolean()),
        onTime: t.Optional(t.Boolean()),
        comment: t.Optional(t.String({ maxLength: 1000 })),
      }),
    },
  )

  .post(
    "/:id/disputes",
    async ({ params, body, biz, user, ip, set }) => {
      const o = await loadMine(params.id, biz.id);
      const side = sideOf(o, biz.id)!;
      if (body.evidenceMediaIds?.length) {
        const ok = await db.select({ id: mediaAsset.id }).from(mediaAsset).where(and(inArray(mediaAsset.id, body.evidenceMediaIds), eq(mediaAsset.organizationId, biz.id), eq(mediaAsset.purpose, "dispute_evidence")));
        if (ok.length !== new Set(body.evidenceMediaIds).size) throw unprocessable("Invalid evidence files");
      }
      await transition({ orderId: o.id, to: "disputed", side, actorUserId: user.id, actorOrgId: biz.id, note: `${body.reason}: ${body.description}` });
      const [d] = await db
        .insert(dispute)
        .values({ orderId: o.id, raisedByOrganizationId: biz.id, raisedByUserId: user.id, reason: body.reason, description: body.description, evidenceMediaIds: body.evidenceMediaIds ?? [] })
        .returning();
      void notifyOrg(side === "buyer" ? o.sellerOrganizationId : o.buyerOrganizationId, { order: ["read"] }, {
        type: "order.disputed",
        title: `Dispute on ${o.code}`,
        body: `${body.reason.replace(/_/g, " ")} — Spare Setu support will review`,
        data: { orderId: o.id, disputeId: d!.id },
      });
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "dispute.raised", entityType: "dispute", entityId: d!.id, ip });
      set.status = 201;
      return d;
    },
    {
      business: { can: { order: ["dispute"] } },
      rateLimit: { max: 5, windowSec: 3600, scope: "dispute.create" },
      params: t.Object({ id: Id }),
      body: t.Object({
        reason: oneOf(["wrong_part", "damaged", "not_delivered", "counterfeit", "quantity_mismatch", "price_mismatch", "other"]),
        description: ShortText(2000),
        evidenceMediaIds: t.Optional(t.Array(Id, { maxItems: 10 })),
      }),
    },
  );
