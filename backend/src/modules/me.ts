/** Current user: profile, notifications, push tokens, legal consent, dashboard, reports, data export. */
import { Elysia, t } from "elysia";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "../db";
import {
  inventoryItem,
  legalAcceptance,
  member,
  notification,
  order,
  organization,
  partRequest,
  pushToken,
  quote,
  report,
  requestRecipient,
} from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { unreadCount } from "../lib/notify";
import { env } from "../config/env";
import { Id, Pagination, page, oneOf } from "./_shared";

export const meModule = new Elysia({ prefix: "/v1/me", tags: ["Me"] })
  .use(http)
  .use(context)
  .get(
    "/",
    async ({ user, session }) => {
      const [businesses, accepted, unread] = await Promise.all([
        db.select({ id: organization.id, name: organization.name, role: member.role }).from(member).innerJoin(organization, eq(organization.id, member.organizationId)).where(eq(member.userId, user.id)),
        db.select({ document: legalAcceptance.document }).from(legalAcceptance).where(and(eq(legalAcceptance.userId, user.id), eq(legalAcceptance.version, env.termsVersion))),
        unreadCount(user.id),
      ]);
      return {
        user,
        activeBusinessId: session.activeOrganizationId,
        businesses,
        unreadNotifications: unread,
        legal: { termsVersion: env.termsVersion, needsAcceptance: !accepted.some((a) => a.document === "terms_of_service") },
      };
    },
    { auth: true },
  )
  .post(
    "/legal/accept",
    async ({ body, user, ip, request }) => {
      await db
        .insert(legalAcceptance)
        .values(body.documents.map((document) => ({ userId: user.id, document, version: env.termsVersion, ipAddress: ip, userAgent: request.headers.get("user-agent")?.slice(0, 300) })))
        .onConflictDoNothing();
      return { ok: true, version: env.termsVersion };
    },
    { auth: true, body: t.Object({ documents: t.Array(oneOf(["terms_of_service", "privacy_policy", "seller_agreement"]), { minItems: 1 }) }) },
  )
  .get(
    "/notifications",
    async ({ user, query }) => {
      const limit = query.limit ?? 30;
      const rows = await db
        .select()
        .from(notification)
        .where(and(eq(notification.userId, user.id), query.unread ? isNull(notification.readAt) : undefined, query.cursor ? lt(notification.id, query.cursor) : undefined))
        .orderBy(desc(notification.id))
        .limit(limit + 1);
      return page(rows, limit);
    },
    { auth: true, query: t.Object({ ...Pagination.properties, unread: t.Optional(t.BooleanString()) }) },
  )
  .post(
    "/notifications/read",
    async ({ user, body }) => {
      await db
        .update(notification)
        .set({ readAt: new Date() })
        .where(and(eq(notification.userId, user.id), isNull(notification.readAt), body.ids ? inArray(notification.id, body.ids) : undefined));
      return { ok: true };
    },
    { auth: true, body: t.Object({ ids: t.Optional(t.Array(Id, { maxItems: 200 })) }) },
  )
  .post(
    "/push-tokens",
    async ({ user, body }) => {
      await db
        .insert(pushToken)
        .values({ userId: user.id, token: body.token, platform: body.platform })
        .onConflictDoUpdate({ target: pushToken.token, set: { userId: user.id, platform: body.platform, lastSeenAt: new Date() } });
      return { ok: true };
    },
    {
      auth: true,
      rateLimit: { max: 20, windowSec: 3600, scope: "push.register" },
      body: t.Object({ token: t.String({ pattern: "^Expo(nent)?PushToken\\[[A-Za-z0-9_-]+\\]$", maxLength: 200 }), platform: oneOf(["ios", "android"]) }),
    },
  )
  .delete(
    "/push-tokens",
    async ({ user, body }) => {
      await db.delete(pushToken).where(and(eq(pushToken.userId, user.id), eq(pushToken.token, body.token)));
      return { ok: true };
    },
    { auth: true, body: t.Object({ token: t.String({ maxLength: 200 }) }) },
  )
  /** Home screen numbers for the active business, both buyer and seller sides. */
  .get(
    "/dashboard",
    async ({ biz }) => {
      const [[buy], [sell], [stock]] = await Promise.all([
        db
          .select({
            openRequests: sql<number>`count(*) filter (where ${partRequest.status} in ('open','quoted'))::int`,
            awaitingDecision: sql<number>`count(*) filter (where ${partRequest.status} = 'quoted')::int`,
          })
          .from(partRequest)
          .where(eq(partRequest.organizationId, biz.id)),
        db
          .select({
            newRequests: sql<number>`count(*) filter (where ${requestRecipient.seenAt} is null and ${requestRecipient.declinedAt} is null)::int`,
          })
          .from(requestRecipient)
          .innerJoin(partRequest, eq(partRequest.id, requestRecipient.requestId))
          .where(and(eq(requestRecipient.organizationId, biz.id), inArray(partRequest.status, ["open", "quoted"]), sql`${partRequest.expiresAt} > now()`)),
        db
          .select({
            activeListings: sql<number>`count(*) filter (where ${inventoryItem.status} = 'active')::int`,
            staleListings: sql<number>`count(*) filter (where ${inventoryItem.status} = 'active' and ${inventoryItem.lastConfirmedAt} < now() - interval '30 days')::int`,
          })
          .from(inventoryItem)
          .where(eq(inventoryItem.organizationId, biz.id)),
      ]);
      const [ord] = await db
        .select({
          buyingActive: sql<number>`count(*) filter (where ${order.buyerOrganizationId} = ${biz.id} and ${order.status} not in ('completed','cancelled'))::int`,
          sellingToConfirm: sql<number>`count(*) filter (where ${order.sellerOrganizationId} = ${biz.id} and ${order.status} = 'placed')::int`,
          sellingActive: sql<number>`count(*) filter (where ${order.sellerOrganizationId} = ${biz.id} and ${order.status} not in ('completed','cancelled'))::int`,
        })
        .from(order)
        .where(sql`${biz.id} in (${order.buyerOrganizationId}, ${order.sellerOrganizationId})`);
      const [pendingQuotes] = await db.select({ n: sql<number>`count(*)::int` }).from(quote).where(and(eq(quote.organizationId, biz.id), eq(quote.status, "submitted")));
      return {
        verificationStatus: biz.profile.verificationStatus,
        buyer: { ...buy, activeOrders: ord?.buyingActive ?? 0 },
        seller: { ...sell, ...stock, ordersToConfirm: ord?.sellingToConfirm ?? 0, activeOrders: ord?.sellingActive ?? 0, liveQuotes: pendingQuotes?.n ?? 0 },
        reputation: { rating: Number(biz.profile.ratingAvg), ratingCount: biz.profile.ratingCount, ordersCompleted: biz.profile.ordersCompleted },
      };
    },
    { business: true },
  )
  .post(
    "/reports",
    async ({ user, body, set }) => {
      const [r] = await db.insert(report).values({ reporterUserId: user.id, ...body }).returning();
      set.status = 201;
      return r;
    },
    {
      auth: true,
      rateLimit: { max: 10, windowSec: 3600, scope: "report.create" },
      body: t.Object({
        entityType: oneOf(["business", "inventory_item", "request", "message", "quote"]),
        entityId: Id,
        reason: oneOf(["fake_business", "counterfeit_part", "spam", "abusive", "fraud", "other"]),
        details: t.Optional(t.String({ maxLength: 2000 })),
      }),
    },
  )
  /** DPDP Act 2023 — right to access: export what we hold about this user. */
  .get(
    "/export",
    async ({ user }) => {
      const [memberships, notifications, consents] = await Promise.all([
        db.select().from(member).where(eq(member.userId, user.id)),
        db.select().from(notification).where(eq(notification.userId, user.id)).limit(1000),
        db.select().from(legalAcceptance).where(eq(legalAcceptance.userId, user.id)),
      ]);
      return { exportedAt: new Date(), user, memberships, consents, notifications };
    },
    { auth: true, rateLimit: { max: 3, windowSec: 86400, scope: "me.export" } },
  );
