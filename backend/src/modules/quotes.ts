/**
 * Quotes: a verified supplier's offer against a request. Price, condition,
 * and — most importantly for a stopped line — how fast the part can be in hand (etaMinutes).
 *
 * A supplier in private mode offers without its name; see lib/privacy.ts for when each side is named.
 */
import { Elysia, t } from "elysia";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { inventoryItem, partRequest, quote, requestRecipient } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { supplierCanSee, withinReachOf } from "./requests";
import { acceptQuote, presentOrder } from "../lib/orders";
import { evaluateQuoteSubstitute } from "../lib/bearings";
import { notifyOrg } from "../lib/notify";
import { orderPlacedSms } from "../lib/sms";
import { audit } from "../lib/audit";
import { haversineKm } from "../lib/geo";
import { assertUnnamed, buyerIsHiddenFrom, CONTACT_RE, quoteForBuyer, quoteForSeller } from "../lib/privacy";
import { env } from "../config/env";
import { conflict, notFound, unprocessable } from "../lib/errors";
import { formatInr } from "../lib/format";
import { Condition, FulfilmentT, GstRate, Id, Pagination, Paise, PaymentTermsT, ShortText, page, oneOf } from "./_shared";

export const quotesModule = new Elysia({ tags: ["Quotes"] })
  .use(http)
  .use(context)

  // ------------------------------------------------------------ supplier submits
  .post(
    "/v1/requests/:id/quotes",
    async ({ params, body, biz, user, ip, set }) => {
      const [req] = await db.select().from(partRequest).where(eq(partRequest.id, params.id));
      if (!req || !(await supplierCanSee(req, biz))) throw notFound("Request");
      if (!["open", "quoted"].includes(req.status) || req.expiresAt.getTime() < Date.now()) throw conflict("This request is no longer accepting quotes");
      if (!req.acceptableConditions.includes(body.condition)) {
        throw unprocessable(`Buyer accepts only: ${req.acceptableConditions.join(", ")}`, { field: "condition" });
      }
      if (body.isEquivalent && !req.acceptEquivalents) throw unprocessable("Buyer wants the exact part, not an equivalent");
      if (body.quantity > req.quantity) throw unprocessable(`Buyer needs ${req.quantity}; you can't quote more`, { field: "quantity" });
      if (body.fulfilmentMode === "pickup" && req.deliveryPreference === "delivery") throw unprocessable("Buyer needs delivery");
      if (body.fulfilmentMode !== "pickup" && req.deliveryPreference === "pickup") throw unprocessable("Buyer will pick up");
      if (body.fulfilmentMode === "seller_delivery") {
        if (!biz.profile.offersDelivery) throw unprocessable("Enable delivery in your business profile first");
        if (!withinReachOf(req, biz.profile, biz.profile.deliveryRadiusKm)) {
          const away = req.buyerHidden ? "" : `${haversineKm(req.lat, req.lng, biz.profile.lat, biz.profile.lng).toFixed(1)} km away, `;
          throw unprocessable(`Buyer is ${away}outside your ${biz.profile.deliveryRadiusKm} km delivery radius`);
        }
      }
      if (biz.profile.privateMode) {
        assertUnnamed(biz.profile, { partDescription: body.partDescription, brandText: body.brandText, notes: body.notes });
        if (body.notes && CONTACT_RE.test(body.notes)) throw unprocessable("Remove the phone number to stay hidden. Contacts are shared once you both agree to the deal.", { field: "notes" });
      }

      if (body.inventoryItemId) {
        const [it] = await db.select().from(inventoryItem).where(and(eq(inventoryItem.id, body.inventoryItemId), eq(inventoryItem.organizationId, biz.id)));
        if (!it || it.status !== "active") throw unprocessable("Linked stock item is not active", { field: "inventoryItemId" });
        if (it.quantity - it.reservedQuantity < body.quantity) throw unprocessable(`Only ${it.quantity - it.reservedQuantity} available in that stock item`);
      }
      const maxValid = Math.min(req.expiresAt.getTime(), Date.now() + 7 * 864e5);
      const validUntil = new Date(Math.min(body.validForHours ? Date.now() + body.validForHours * 3600_000 : Date.now() + 24 * 3600_000, maxValid));

      const created = await db.transaction(async (tx) => {
        const [q] = await tx
          .insert(quote)
          .values({
            requestId: req.id,
            organizationId: biz.id,
            createdByUserId: user.id,
            inventoryItemId: body.inventoryItemId,
            partDescription: body.partDescription,
            partNumber: body.partNumber,
            brandText: body.brandText,
            isEquivalent: body.isEquivalent ?? false,
            condition: body.condition,
            quantity: body.quantity,
            unitPricePaise: body.unitPricePaise,
            gstRatePercent: String(body.gstRatePercent ?? 18),
            hsnCode: body.hsnCode,
            deliveryFeePaise: body.deliveryFeePaise ?? 0,
            fulfilmentMode: body.fulfilmentMode,
            etaMinutes: body.etaMinutes,
            warrantyDays: body.warrantyDays ?? 0,
            paymentTerms: body.paymentTerms ?? biz.profile.defaultPaymentTerms,
            notes: body.notes,
            validUntil,
            sellerHidden: biz.profile.privateMode,
          })
          .returning();
        await tx
          .update(partRequest)
          .set({ quotesCount: sql`${partRequest.quotesCount} + 1`, status: sql`case when ${partRequest.status} = 'open' then 'quoted'::request_status else ${partRequest.status} end` })
          .where(eq(partRequest.id, req.id));
        // Suppliers that found the request via "nearby" become recipients for tracking + response-time stats.
        await tx
          .insert(requestRecipient)
          .values({ requestId: req.id, organizationId: biz.id, reason: "nearby_supplier", distanceKm: haversineKm(req.lat, req.lng, biz.profile.lat, biz.profile.lng), seenAt: new Date() })
          .onConflictDoNothing();
        return q!;
      });

      void notifyOrg(req.organizationId, { request: ["read"] }, {
        type: "quote.new",
        title: `New offer for ${req.title}`,
        body: `${formatInr(body.unitPricePaise)}/unit · ready in ${humanEta(body.etaMinutes)} · ${body.condition.replace(/_/g, " ")}`,
        data: { requestId: req.id, quoteId: created.id },
        email: req.urgency === "line_down" ? { subject: `Offer received: ${req.title}`, ctaUrl: `${env.appUrl.replace(/\/$/, "")}/requests/${req.id}` } : undefined,
      });
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "quote.submitted", entityType: "quote", entityId: created.id, ip });
      set.status = 201;
      return created;
    },
    {
      business: { can: { quote: ["create"] }, verified: true },
      rateLimit: { max: 60, windowSec: 600, scope: "quote.create" },
      params: t.Object({ id: Id }),
      body: t.Object({
        inventoryItemId: t.Optional(Id),
        partDescription: ShortText(300),
        partNumber: t.Optional(t.String({ maxLength: 80 })),
        brandText: t.Optional(t.String({ maxLength: 80 })),
        isEquivalent: t.Optional(t.Boolean()),
        condition: Condition,
        quantity: t.Integer({ minimum: 1, maximum: 100000 }),
        unitPricePaise: Paise,
        gstRatePercent: t.Optional(GstRate),
        hsnCode: t.Optional(t.String({ pattern: "^[0-9]{4,8}$" })),
        deliveryFeePaise: t.Optional(Paise),
        fulfilmentMode: FulfilmentT,
        etaMinutes: t.Integer({ minimum: 0, maximum: 60 * 24 * 30 }),
        warrantyDays: t.Optional(t.Integer({ minimum: 0, maximum: 3650 })),
        paymentTerms: t.Optional(PaymentTermsT),
        notes: t.Optional(t.String({ maxLength: 1000 })),
        validForHours: t.Optional(t.Integer({ minimum: 1, maximum: 168 })),
      }),
    },
  )

  .get(
    "/v1/quotes/mine",
    async ({ query, biz }) => {
      const limit = query.limit ?? 20;
      const rows = await db
        .select({ q: quote, requestTitle: partRequest.title, requestCode: partRequest.code, requestStatus: partRequest.status, buyerHidden: buyerIsHiddenFrom(biz.id) })
        .from(quote)
        .innerJoin(partRequest, eq(partRequest.id, quote.requestId))
        .where(and(eq(quote.organizationId, biz.id), query.status ? eq(quote.status, query.status) : undefined, query.cursor ? lt(quote.id, query.cursor) : undefined))
        .orderBy(desc(quote.id))
        .limit(limit + 1);
      const p = page(rows.map((r) => ({ ...quoteForSeller(r.q, r.buyerHidden), request: { title: r.requestTitle, code: r.requestCode, status: r.requestStatus } })), limit);
      return p;
    },
    {
      business: { can: { quote: ["read"] } },
      query: t.Object({ ...Pagination.properties, status: t.Optional(oneOf(["submitted", "accepted", "rejected", "withdrawn", "expired"])) }),
    },
  )

  .post(
    "/v1/quotes/:id/withdraw",
    async ({ params, biz, user }) => {
      const r = await db
        .update(quote)
        .set({ status: "withdrawn" })
        .where(and(eq(quote.id, params.id), eq(quote.organizationId, biz.id), eq(quote.status, "submitted")))
        .returning();
      if (!r.length) throw conflict("Only submitted quotes can be withdrawn");
      await db.update(partRequest).set({ quotesCount: sql`greatest(${partRequest.quotesCount} - 1, 0)` }).where(eq(partRequest.id, r[0]!.requestId));
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "quote.withdrawn", entityType: "quote", entityId: params.id });
      return { ok: true };
    },
    { business: { can: { quote: ["withdraw"] } }, params: t.Object({ id: Id }) },
  )

  // ------------------------------------------------------------ buyer decides
  .post(
    "/v1/quotes/:id/reject",
    async ({ params, body, biz }) => {
      const [q] = await db
        .select({ id: quote.id, status: quote.status, sellerId: quote.organizationId, requestTitle: partRequest.title, requestId: partRequest.id, buyerHidden: partRequest.buyerHidden })
        .from(quote)
        .innerJoin(partRequest, eq(partRequest.id, quote.requestId))
        .where(and(eq(quote.id, params.id), eq(partRequest.organizationId, biz.id)));
      if (!q) throw notFound("Quote");
      if (q.status !== "submitted") throw conflict(`Quote is ${q.status}`);
      if (q.buyerHidden) assertUnnamed(biz.profile, { reason: body.reason }); // the seller reads this
      await db.update(quote).set({ status: "rejected", rejectionReason: body.reason }).where(eq(quote.id, q.id));
      void notifyOrg(q.sellerId, { quote: ["read"] }, { type: "quote.rejected", title: "Offer not accepted", body: `${q.requestTitle}: ${body.reason ?? "buyer went with another offer"}`, data: { quoteId: q.id, requestId: q.requestId } });
      return { ok: true };
    },
    { business: { can: { purchase: ["reject_quote"] } }, params: t.Object({ id: Id }), body: t.Object({ reason: t.Optional(t.String({ maxLength: 300 })) }) },
  )

  /**
   * V4: a technician (maintenance role, owner or admin) confirms a substitute /
   * equivalent bearing before the buyer can accept the quote and place an order.
   */
  .post(
    "/v1/quotes/:id/approve-substitute",
    async ({ params, body, biz, user, ip }) => {
      const [row] = await db
        .select({ q: quote, req: partRequest })
        .from(quote)
        .innerJoin(partRequest, eq(partRequest.id, quote.requestId))
        .where(and(eq(quote.id, params.id), eq(partRequest.organizationId, biz.id)));
      if (!row) throw notFound("Quote");
      if (row.q.status !== "submitted") throw conflict(`Quote is ${row.q.status}`);
      if (!["open", "quoted"].includes(row.req.status)) throw conflict(`Request is ${row.req.status}`);
      const check = evaluateQuoteSubstitute({ request: row.req, quote: row.q });
      if (!check.requiresApproval) throw unprocessable("This offer is not a substitute and does not need technician approval");
      const note = body.note?.trim() || null;
      const [updated] = await db
        .update(quote)
        .set({
          substituteApprovedByUserId: user.id,
          substituteApprovedByName: user.name,
          substituteApproverRole: biz.role,
          substituteApprovedAt: new Date(),
          substituteApprovalNote: note,
        })
        .where(eq(quote.id, row.q.id))
        .returning();
      await audit({
        actorUserId: user.id,
        organizationId: biz.id,
        action: "quote.substitute_approved",
        entityType: "quote",
        entityId: row.q.id,
        ip,
        meta: { requestId: row.req.id, partNumber: row.q.partNumber, role: biz.role, note },
      });
      // Only live offers can be approved, so an unnamed seller is still unnamed here.
      return quoteForBuyer(updated!, updated!.sellerHidden);
    },
    {
      business: { can: { purchase: ["approve_substitute"] } },
      rateLimit: { max: 30, windowSec: 600, scope: "quote.approve_substitute" },
      params: t.Object({ id: Id }),
      body: t.Object({ note: t.Optional(t.String({ maxLength: 300 })) }),
      detail: { summary: "Record technician approval for a substitute/equivalent quote before it can be accepted" },
    },
  )

  .post(
    "/v1/quotes/:id/accept",
    async ({ params, body, biz, user, ip, set }) => {
      const { order, handoverCode } = await acceptQuote({ quoteId: params.id, buyerOrgId: biz.id, userId: user.id, buyerPoNumber: body.buyerPoNumber, deliveryAddress: body.deliveryAddress });
      const what = `${order.quantity} × ${order.partSnapshot.description}`;
      const buyerName = order.buyerSnapshot.tradeName ?? order.buyerSnapshot.legalName;
      void notifyOrg(order.sellerOrganizationId, { order: ["fulfil"] }, {
        type: "order.placed",
        title: order.sellerHidden ? `${buyerName} accepted your offer` : `🎉 Order ${order.code} placed`,
        body: order.sellerHidden ? `${what}. They can't see your name yet. Confirm to share it, or decline and stay hidden.` : `${what} — confirm it now`,
        data: { orderId: order.id },
        email: {
          subject: `New order ${order.code} on Spare Setu`,
          ctaUrl: `${env.appUrl.replace(/\/$/, "")}/orders/${order.id}`,
          ctaLabel: order.sellerHidden ? "Review order" : "Confirm order",
        },
        sms: {
          text: orderPlacedSms({
            code: order.code,
            quantity: order.quantity,
            description: order.partSnapshot.description,
            orderId: order.id,
            appUrl: env.appUrl,
          }),
          tag: "order_placed",
        },
      });
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "order.placed", entityType: "order", entityId: order.id, ip, meta: { quoteId: params.id, totalPaise: order.totalPaise } });
      set.status = 201;
      return { order: presentOrder(order, biz.id), handoverCode };
    },
    {
      business: { can: { purchase: ["accept_quote"] } },
      rateLimit: { max: 30, windowSec: 600, scope: "quote.accept" },
      params: t.Object({ id: Id }),
      body: t.Object({ buyerPoNumber: t.Optional(t.String({ maxLength: 60 })), deliveryAddress: t.Optional(t.String({ maxLength: 400 })) }),
      detail: { summary: "Accept a quote. Creates an order and returns the one-time handover code for the buyer." },
    },
  );

function humanEta(min: number) {
  if (min < 60) return `${min} min`;
  if (min < 60 * 24) return `${Math.round(min / 60)} h`;
  return `${Math.round(min / 1440)} days`;
}
