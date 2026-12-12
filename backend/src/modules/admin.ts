/**
 * Spare Setu staff console API: KYB review, disputes, moderation, catalog curation,
 * launch geography, audit trail and the platform health metrics that matter
 * (time-to-first-quote, fill rate).
 */
import { Elysia, t } from "elysia";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db";
import {
  auditLog,
  brand,
  businessBrand,
  businessProfile,
  dispute,
  industrialArea,
  mediaAsset,
  order,
  organization,
  part,
  partCategory,
  partRequest,
  report,
  verificationDocument,
} from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { signedUrl } from "../lib/imagekit";
import { transition } from "../lib/orders";
import { notifyOrg } from "../lib/notify";
import { audit } from "../lib/audit";
import { slugify } from "../lib/parts";
import { conflict, notFound, unprocessable } from "../lib/errors";
import { Id, Pagination, ShortText, page, oneOf } from "./_shared";

export const adminModule = new Elysia({ prefix: "/v1/admin", tags: ["Admin"] })
  .use(http)
  .use(context)

  // ------------------------------------------------------------ KYB
  .get(
    "/verifications",
    async ({ query }) => {
      const limit = query.limit ?? 20;
      const rows = await db
        .select({ p: businessProfile, name: organization.name })
        .from(businessProfile)
        .innerJoin(organization, eq(organization.id, businessProfile.organizationId))
        .where(and(eq(businessProfile.verificationStatus, query.status ?? "pending"), query.cursor ? lt(businessProfile.organizationId, query.cursor) : undefined))
        .orderBy(desc(businessProfile.organizationId))
        .limit(limit + 1);
      const ids = rows.map((r) => r.p.organizationId);
      const docs = ids.length
        ? await db
            .select({ d: verificationDocument, url: mediaAsset.url, mime: mediaAsset.mimeType })
            .from(verificationDocument)
            .innerJoin(mediaAsset, eq(mediaAsset.id, verificationDocument.mediaId))
            .where(inArray(verificationDocument.organizationId, ids))
        : [];
      // Flag GSTIN/PAN reuse across businesses — a common fraud signal.
      const pans = rows.map((r) => r.p.pan).filter((x): x is string => !!x);
      const panCounts = pans.length
        ? await db.select({ pan: businessProfile.pan, n: sql<number>`count(*)::int` }).from(businessProfile).where(inArray(businessProfile.pan, pans)).groupBy(businessProfile.pan)
        : [];
      return page(
        rows.map((r) => ({
          id: r.p.organizationId,
          name: r.name,
          profile: r.p,
          riskFlags: [
            ...(!r.p.gstin && !r.p.udyamNumber ? ["no_gstin_or_udyam"] : []),
            ...((panCounts.find((c) => c.pan === r.p.pan)?.n ?? 0) > 1 ? ["pan_shared_with_other_business"] : []),
          ],
          documents: docs.filter((d) => d.d.organizationId === r.p.organizationId).map((d) => ({ ...d.d, mimeType: d.mime, viewUrl: signedUrl(d.url, 900) })),
        })),
        limit,
      );
    },
    {
      platform: { verification: ["read"] },
      query: t.Object({ ...Pagination.properties, status: t.Optional(oneOf(["unverified", "pending", "verified", "rejected", "suspended"])) }),
    },
  )
  .post(
    "/businesses/:id/verification",
    async ({ params, body, user, ip }) => {
      const [p] = await db.select().from(businessProfile).where(eq(businessProfile.organizationId, params.id));
      if (!p) throw notFound("Business");
      const next = { approve: "verified", reject: "rejected", suspend: "suspended", reinstate: "verified" } as const;
      if (body.decision === "approve" && p.verificationStatus !== "pending") throw conflict("Only pending businesses can be approved");
      if (body.decision === "reinstate" && p.verificationStatus !== "suspended") throw conflict("Only suspended businesses can be reinstated");
      if ((body.decision === "reject" || body.decision === "suspend") && !body.note) throw unprocessable("A note is required");

      await db.transaction(async (tx) => {
        for (const d of body.documents ?? []) {
          await tx
            .update(verificationDocument)
            .set({ status: d.status, reviewerNote: d.note, reviewedByUserId: user.id, reviewedAt: new Date() })
            .where(and(eq(verificationDocument.id, d.id), eq(verificationDocument.organizationId, params.id)));
        }
        await tx
          .update(businessProfile)
          .set({
            verificationStatus: next[body.decision],
            verificationNote: body.note,
            ...(next[body.decision] === "verified" ? { verifiedAt: new Date(), verifiedByUserId: user.id } : {}),
          })
          .where(eq(businessProfile.organizationId, params.id));
        if (body.decision === "suspend") {
          // Suspended sellers stop appearing in search; open quotes are withdrawn.
          await tx.execute(sql`update quote set status = 'withdrawn' where organization_id = ${params.id} and status = 'submitted'`);
          await tx.execute(sql`update inventory_item set status = 'paused' where organization_id = ${params.id} and status = 'active'`);
        }
      });
      const copy = {
        approve: ["✅ Your business is verified", "You can now quote on requests and receive orders."],
        reject: ["Verification needs attention", body.note ?? "Please re-upload your documents."],
        suspend: ["Business suspended", body.note ?? "Contact support."],
        reinstate: ["Business reinstated", "Your account is active again."],
      }[body.decision];
      void notifyOrg(params.id, { business: ["submit_verification"] }, { type: "verification.result", title: copy[0]!, body: copy[1]!, data: { status: next[body.decision] }, email: { subject: copy[0]! } });
      await audit({ actorUserId: user.id, organizationId: params.id, action: `admin.business_${body.decision}`, entityType: "business", entityId: params.id, ip, meta: { note: body.note } });
      return { status: next[body.decision] };
    },
    {
      platform: { verification: ["review"] },
      params: t.Object({ id: Id }),
      body: t.Object({
        decision: oneOf(["approve", "reject", "suspend", "reinstate"]),
        note: t.Optional(t.String({ maxLength: 1000 })),
        documents: t.Optional(t.Array(t.Object({ id: Id, status: oneOf(["accepted", "rejected"]), note: t.Optional(t.String({ maxLength: 500 })) }))),
      }),
    },
  )
  .post(
    "/businesses/:id/brands/:brandId/authorisation",
    async ({ params, body, user }) => {
      const r = await db
        .update(businessBrand)
        .set({ authorisationVerified: body.verified })
        .where(and(eq(businessBrand.organizationId, params.id), eq(businessBrand.brandId, params.brandId), eq(businessBrand.isAuthorisedDealer, true)))
        .returning();
      if (!r.length) throw notFound("Dealer authorisation claim");
      await audit({ actorUserId: user.id, organizationId: params.id, action: "admin.brand_authorisation", entityType: "business_brand", entityId: params.brandId, meta: body });
      return r[0];
    },
    { platform: { verification: ["review"] }, params: t.Object({ id: Id, brandId: Id }), body: t.Object({ verified: t.Boolean() }) },
  )

  // ------------------------------------------------------------ disputes
  .get(
    "/disputes",
    ({ query }) =>
      db
        .select({ d: dispute, orderCode: order.code, totalPaise: order.totalPaise, buyer: order.buyerSnapshot, seller: order.sellerSnapshot })
        .from(dispute)
        .innerJoin(order, eq(order.id, dispute.orderId))
        .where(eq(dispute.status, query.status ?? "open"))
        .orderBy(dispute.createdAt)
        .limit(100),
    { platform: { moderation: ["read"] }, query: t.Object({ status: t.Optional(oneOf(["open", "under_review", "resolved", "rejected"])) }) },
  )
  .post(
    "/disputes/:id/resolve",
    async ({ params, body, user, ip }) => {
      const [d] = await db.select().from(dispute).where(eq(dispute.id, params.id));
      if (!d) throw notFound("Dispute");
      if (d.status === "resolved" || d.status === "rejected") throw conflict("Dispute already closed");
      await transition({ orderId: d.orderId, to: body.orderOutcome, side: "staff", actorUserId: user.id, actorOrgId: null, note: `Dispute resolution: ${body.resolution}` });
      await db.update(dispute).set({ status: body.upheld ? "resolved" : "rejected", resolution: body.resolution, resolvedByUserId: user.id, resolvedAt: new Date() }).where(eq(dispute.id, d.id));
      await audit({ actorUserId: user.id, action: "admin.dispute_resolved", entityType: "dispute", entityId: d.id, ip, meta: body });
      return { ok: true };
    },
    {
      platform: { moderation: ["act"] },
      params: t.Object({ id: Id }),
      body: t.Object({ orderOutcome: oneOf(["completed", "cancelled"]), upheld: t.Boolean(), resolution: ShortText(2000) }),
    },
  )

  // ------------------------------------------------------------ moderation reports
  .get("/reports", ({ query }) => db.select().from(report).where(eq(report.status, query.status ?? "open")).orderBy(report.createdAt).limit(100), {
    platform: { moderation: ["read"] },
    query: t.Object({ status: t.Optional(oneOf(["open", "actioned", "dismissed"])) }),
  })
  .post(
    "/reports/:id",
    async ({ params, body, user }) => {
      const [r] = await db.update(report).set({ status: body.status, actionNote: body.note, actionedByUserId: user.id }).where(eq(report.id, params.id)).returning();
      if (!r) throw notFound("Report");
      return r;
    },
    { platform: { moderation: ["act"] }, params: t.Object({ id: Id }), body: t.Object({ status: oneOf(["actioned", "dismissed"]), note: t.Optional(t.String({ maxLength: 1000 })) }) },
  )

  // ------------------------------------------------------------ catalog curation
  .post(
    "/categories",
    async ({ body, set }) => {
      const [c] = await db.insert(partCategory).values({ ...body, slug: slugify(body.name) }).returning();
      set.status = 201;
      return c;
    },
    {
      platform: { catalog: ["manage"] },
      body: t.Object({ name: ShortText(80), parentId: t.Optional(Id), hsnHint: t.Optional(t.String({ pattern: "^[0-9]{4,8}$" })), sortOrder: t.Optional(t.Integer()) }),
    },
  )
  .post(
    "/parts/:id/verify",
    async ({ params, body }) => {
      const [p] = await db.update(part).set({ isVerified: body.verified }).where(eq(part.id, params.id)).returning({ id: part.id, isVerified: part.isVerified });
      if (!p) throw notFound("Part");
      return p;
    },
    { platform: { catalog: ["manage"] }, params: t.Object({ id: Id }), body: t.Object({ verified: t.Boolean() }) },
  )
  .post(
    "/brands/:id/verify",
    async ({ params, body }) => {
      const [b] = await db.update(brand).set({ isVerified: body.verified }).where(eq(brand.id, params.id)).returning();
      if (!b) throw notFound("Brand");
      return b;
    },
    { platform: { catalog: ["manage"] }, params: t.Object({ id: Id }), body: t.Object({ verified: t.Boolean() }) },
  )
  .post(
    "/areas",
    async ({ body, set }) => {
      const [a] = await db.insert(industrialArea).values({ ...body, slug: slugify(body.name) }).returning();
      set.status = 201;
      return a;
    },
    {
      platform: { catalog: ["manage"] },
      body: t.Object({
        name: ShortText(120),
        authority: ShortText(40),
        city: ShortText(80),
        district: ShortText(80),
        state: ShortText(80),
        stateCode: t.String({ pattern: "^[0-9]{2}$" }),
        centerLat: t.Number({ minimum: 6, maximum: 38 }),
        centerLng: t.Number({ minimum: 68, maximum: 98 }),
        radiusKm: t.Optional(t.Number({ minimum: 1, maximum: 100 })),
        isLive: t.Optional(t.Boolean()),
      }),
    },
  )
  .patch(
    "/areas/:id",
    async ({ params, body }) => {
      const [a] = await db.update(industrialArea).set(body).where(eq(industrialArea.id, params.id)).returning();
      if (!a) throw notFound("Area");
      return a;
    },
    { platform: { catalog: ["manage"] }, params: t.Object({ id: Id }), body: t.Object({ isLive: t.Optional(t.Boolean()), radiusKm: t.Optional(t.Number({ minimum: 1, maximum: 100 })) }) },
  )

  // ------------------------------------------------------------ audit + metrics
  .get(
    "/audit",
    async ({ query }) => {
      const limit = query.limit ?? 50;
      const rows = await db
        .select()
        .from(auditLog)
        .where(
          and(
            query.organizationId ? eq(auditLog.organizationId, query.organizationId) : undefined,
            query.actorUserId ? eq(auditLog.actorUserId, query.actorUserId) : undefined,
            query.entityId ? eq(auditLog.entityId, query.entityId) : undefined,
            query.cursor ? lt(auditLog.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(auditLog.id))
        .limit(limit + 1);
      return page(rows, limit);
    },
    { platform: { audit: ["read"] }, query: t.Object({ ...Pagination.properties, organizationId: t.Optional(Id), actorUserId: t.Optional(Id), entityId: t.Optional(Id) }) },
  )
  .get(
    "/metrics",
    async ({ query }) => {
      const days = query.days ?? 30;
      const since = sql`now() - make_interval(days => ${days})`;
      const [businesses] = await db
        .select({
          total: sql<number>`count(*)::int`,
          verified: sql<number>`count(*) filter (where verification_status = 'verified')::int`,
          pending: sql<number>`count(*) filter (where verification_status = 'pending')::int`,
          sellers: sql<number>`count(*) filter (where business_type <> 'manufacturer')::int`,
        })
        .from(businessProfile);
      const [requests] = await db
        .select({
          total: sql<number>`count(*)::int`,
          lineDown: sql<number>`count(*) filter (where urgency = 'line_down')::int`,
          withQuote: sql<number>`count(*) filter (where quotes_count > 0)::int`,
          fulfilled: sql<number>`count(*) filter (where status in ('ordered','fulfilled'))::int`,
          expiredUnmet: sql<number>`count(*) filter (where status = 'expired')::int`,
        })
        .from(partRequest)
        .where(sql`${partRequest.createdAt} > ${since}`);
      // The north-star metric: how fast does a stopped line get its first offer?
      const ttq = await db.execute(sql`
        select percentile_cont(0.5) within group (order by mins) as p50, percentile_cont(0.9) within group (order by mins) as p90
        from (select extract(epoch from (min(q.created_at) - r.created_at)) / 60 as mins
              from part_request r join quote q on q.request_id = r.id
              where r.created_at > ${since} group by r.id, r.created_at) t`);
      const tth = await db.execute(sql`
        select percentile_cont(0.5) within group (order by hrs) as p50
        from (select extract(epoch from (o.delivered_at - r.created_at)) / 3600 as hrs
              from "order" o join part_request r on r.id = o.request_id
              where o.delivered_at is not null and r.created_at > ${since}) t`);
      const [orders] = await db
        .select({
          total: sql<number>`count(*)::int`,
          completed: sql<number>`count(*) filter (where status = 'completed')::int`,
          gmvPaise: sql<number>`coalesce(sum(total_paise) filter (where status in ('delivered','completed')), 0)::bigint`,
          disputed: sql<number>`count(*) filter (where status = 'disputed')::int`,
        })
        .from(order)
        .where(sql`${order.createdAt} > ${since}`);
      const row = (r: { rows: any[] }) => r.rows[0] ?? {};
      return {
        windowDays: days,
        businesses,
        requests: { ...requests, fillRate: requests && requests.total ? requests.fulfilled / requests.total : null },
        minutesToFirstQuote: { p50: row(ttq).p50 ?? null, p90: row(ttq).p90 ?? null },
        hoursRequestToPartInHand: { p50: row(tth).p50 ?? null },
        orders,
      };
    },
    { platform: { audit: ["read"] }, query: t.Object({ days: t.Optional(t.Numeric({ minimum: 1, maximum: 365 })) }) },
  );
