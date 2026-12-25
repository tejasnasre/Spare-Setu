/**
 * Part requests — the heart of Spare Setu.
 *
 * A factory with a stopped line posts "I need X". We immediately:
 *   1. return in-stock matches nearby (instant answer if data exists), and
 *   2. broadcast the request to suppliers who list it OR deal in that category/brand nearby,
 *      so it works even when nobody's stock list is complete.
 * Suppliers answer from their inbox with quotes (see quotes.ts).
 *
 * Businesses in private mode are asked quietly: the buyer never learns that one was matched, and a
 * buyer in private mode is not named to suppliers until it accepts their offer (lib/privacy.ts).
 */
import { Elysia, t } from "elysia";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "../db";
import {
  brand,
  businessProfile,
  mediaAsset,
  order,
  organization,
  part,
  partRequest,
  quote,
  requestMedia,
  requestRecipient,
} from "../db/schema";
import { context, type BusinessCtx } from "../plugins/context";
import { http } from "../plugins/http";
import { findLikelySuppliers, findStock, type Audience } from "../lib/matching";
import { normalizePartNumber } from "../lib/parts";
import { evaluateQuoteSubstitute } from "../lib/bearings";
import { cellDistanceKmSql, distanceKmSql, haversineKm, mayBeWithin } from "../lib/geo";
import { assertUnnamed, buyerIsHiddenFrom, dealState, hiddenBusiness, HIDDEN_NAME, identifies, quoteForBuyer, quoteForSeller, sellerIsHidden } from "../lib/privacy";
import { shortCode } from "../lib/ids";
import { notifyOrg } from "../lib/notify";
import { requestAlertSms } from "../lib/sms";
import { signedPhotoUrl, signedUrl } from "../lib/imagekit";
import { audit } from "../lib/audit";
import { env } from "../config/env";
import { conflict, forbidden, notFound, unprocessable } from "../lib/errors";
import { log } from "../lib/logger";
import { Condition, Id, Lat, Lng, Pagination, Paise, ShortText, Unit, page, oneOf } from "./_shared";
import { publicBusiness } from "./business";

const UrgencyT = oneOf(["line_down", "urgent", "planned"]);
const EXPIRY_H = { line_down: 24, urgent: 72, planned: 24 * 14 } as const;
const DEFAULT_RADIUS = { line_down: 30, urgent: 25, planned: 60 } as const;
const MAX_RECIPIENTS = 60;
const OPEN_LIMIT = { verified: 50, other: 3 };

/** Smart Match alerting: five best suppliers first, then widen in waves if nobody replies. */
export const FIRST_WAVE_SIZE = 5;
const FOLLOWUP_WAVE_SIZE = 10;
const MANUAL_WAVE_SIZE = 20;
export const MAX_AUTO_WAVES = 4;
export const MAX_AUTO_RADIUS_KM = 150;
/** How long to wait after an alert wave with no quote before widening automatically. */
export const AUTO_WIDEN_DELAY_MS = { line_down: 10 * 60_000, urgent: 30 * 60_000, planned: 120 * 60_000 } as const;

type Req = typeof partRequest.$inferSelect;

function strip(r: Req) {
  const { searchVector, ...rest } = r;
  return rest;
}

/** Rank candidate suppliers for a request within a radius: stock matches first, then dealers by distance. */
async function supplierCandidates(req: Req, radiusKm: number, audience: Audience) {
  const [stock, likely] = await Promise.all([
    findStock({
      audience,
      text: [req.title, req.brandText].filter(Boolean).join(" "),
      partNumber: req.rawPartNumber,
      partId: req.partId,
      lat: req.lat,
      lng: req.lng,
      radiusKm,
      conditions: req.acceptableConditions,
      excludeOrgId: req.organizationId,
      limit: 50,
    }),
    findLikelySuppliers({
      audience,
      lat: req.lat,
      lng: req.lng,
      radiusKm,
      categoryId: req.categoryId,
      brandId: req.brandId,
      excludeOrgId: req.organizationId,
      limit: MAX_RECIPIENTS,
    }),
  ]);

  const recipients = new Map<string, Omit<typeof requestRecipient.$inferInsert, "requestId" | "wave">>();
  for (const s of stock) {
    if (s.textScore < 0.3 || recipients.has(s.sellerId)) continue;
    recipients.set(s.sellerId, {
      organizationId: s.sellerId,
      reason: s.textScore >= 0.95 ? "stock_match" : "catalog_match",
      matchScore: s.score,
      distanceKm: s.distanceKm,
      matchedItemId: s.itemId,
    });
  }
  for (const l of likely) {
    if (recipients.size >= MAX_RECIPIENTS) break;
    if (recipients.has(l.organizationId)) continue;
    recipients.set(l.organizationId, {
      organizationId: l.organizationId,
      reason: req.categoryId || req.brandId ? "category_dealer" : "nearby_supplier",
      matchScore: 0.2,
      distanceKm: l.distanceKm,
    });
  }
  return { stock, ordered: [...recipients.values()] };
}

function notifyWave(req: Req, inserted: { organizationId: string; reason: string }[], quiet: Set<string>) {
  const lineDown = req.urgency === "line_down";
  void Promise.allSettled(
    inserted.map((r) =>
      notifyOrg(r.organizationId, { quote: ["create"] }, {
        type: lineDown ? "request.line_down" : "request.new",
        title: lineDown ? `🚨 Line down: ${req.title}` : `New request: ${req.title}`,
        body: `${req.quantity} ${req.unit}${r.reason === "stock_match" ? " — matches your stock" : ""}. ${
          quiet.has(r.organizationId) ? "The buyer isn't told we asked you. You can offer without showing your name." : "Reply fast to win the order."
        }`,
        data: { requestId: req.id, code: req.code },
        email: lineDown
          ? { subject: `Line-down request near you: ${req.title}`, ctaUrl: `${env.appUrl.replace(/\/$/, "")}/incoming/${req.id}`, ctaLabel: "Send a quote" }
          : undefined,
        sms: {
          text: requestAlertSms({
            code: req.code,
            title: req.title,
            quantity: req.quantity,
            unit: req.unit,
            urgency: req.urgency,
            stockMatch: r.reason === "stock_match",
            requestId: req.id,
            appUrl: env.appUrl,
          }),
          tag: lineDown ? "request_line_down" : "request_new",
        },
      }),
    ),
  ).then((rs) => rs.forEach((r) => r.status === "rejected" && log.warn("notify.failed", { err: String(r.reason) })));
}

/**
 * Send one alert wave: pick the highest-ranked suppliers not contacted yet, record
 * them with the wave number and notify them. Idempotent per supplier. Returns the
 * request's in-stock matches for the buyer (not just the notified wave).
 *
 * Private businesses are asked on top of the wave and left out of `recipientsCount`. If they took up
 * wave slots or were counted, a buyer could tell from the number that a hidden factory has the part.
 */
export async function dispatchWave(req: Req, opts: { wave: number; limit: number; radiusKm?: number }) {
  const radiusKm = opts.radiusKm ?? req.searchRadiusKm;
  const [open, hidden, existing] = await Promise.all([
    supplierCandidates(req, radiusKm, "public"),
    supplierCandidates(req, radiusKm, "private"),
    db.select({ organizationId: requestRecipient.organizationId }).from(requestRecipient).where(eq(requestRecipient.requestId, req.id)),
  ]);
  const seen = new Set(existing.map((e) => e.organizationId));
  const next = (list: typeof open.ordered) => list.filter((r) => !seen.has(r.organizationId)).slice(0, opts.limit);
  const picked = [...next(open.ordered), ...next(hidden.ordered)];
  const quiet = new Set(hidden.ordered.map((r) => r.organizationId));
  const inserted = picked.length
    ? await db
        .insert(requestRecipient)
        .values(picked.map((p) => ({ ...p, requestId: req.id, wave: opts.wave })))
        .onConflictDoNothing()
        .returning({ organizationId: requestRecipient.organizationId, reason: requestRecipient.reason })
    : [];
  await db
    .update(partRequest)
    .set({
      recipientsCount: sql`${partRequest.recipientsCount} + ${inserted.filter((r) => !quiet.has(r.organizationId)).length}`,
      waveCount: sql`greatest(${partRequest.waveCount}, ${opts.wave})`,
      lastWaveAt: new Date(),
      ...(opts.radiusKm !== undefined ? { searchRadiusKm: opts.radiusKm } : {}),
    })
    .where(eq(partRequest.id, req.id));
  if (inserted.length) notifyWave(req, inserted, quiet);
  log.info("request.wave", { requestId: req.id, wave: opts.wave, radiusKm, inserted: inserted.length });
  return { inserted: inserted.length, stockMatches: open.stock.filter((s) => s.textScore >= 0.3).slice(0, 20) };
}

/** Initial broadcast on request creation: alert the five best suppliers first. */
export async function broadcast(req: Req) {
  const { stockMatches } = await dispatchWave(req, { wave: 1, limit: FIRST_WAVE_SIZE });
  return stockMatches;
}

/**
 * Sweeper auto-widen: alert the next batch of suppliers and stretch the radius on
 * requests that are still open with no quote. Stops after MAX_AUTO_WAVES.
 */
export async function autoWiden(req: Req) {
  if (req.waveCount >= MAX_AUTO_WAVES) return { inserted: 0, stockMatches: [] };
  const radiusKm = Math.min(MAX_AUTO_RADIUS_KM, Math.max(req.searchRadiusKm + 5, Math.round(req.searchRadiusKm * 1.5)));
  return dispatchWave(req, { wave: req.waveCount + 1, limit: FOLLOWUP_WAVE_SIZE, radiusKm });
}

async function loadOwn(id: string, orgId: string) {
  const [r] = await db.select().from(partRequest).where(and(eq(partRequest.id, id), eq(partRequest.organizationId, orgId)));
  if (!r) throw notFound("Request");
  return r;
}

/** A supplier may see a request if it was routed to them or it is open and within reach. */
export async function supplierCanSee(req: Req, biz: BusinessCtx) {
  if (req.organizationId === biz.id) return false;
  const [rec] = await db
    .select({ id: requestRecipient.organizationId })
    .from(requestRecipient)
    .where(and(eq(requestRecipient.requestId, req.id), eq(requestRecipient.organizationId, biz.id)));
  if (rec) return true;
  return withinReachOf(req, biz.profile, Math.max(req.searchRadiusKm, biz.profile.deliveryRadiusKm));
}

/** Is the buyer within `radiusKm` of this supplier? A hidden buyer is only placed roughly, so its limit is rough too. */
export function withinReachOf(req: Req, supplier: { lat: number; lng: number }, radiusKm: number) {
  return req.buyerHidden ? mayBeWithin(req, supplier, radiusKm) : haversineKm(req.lat, req.lng, supplier.lat, supplier.lng) <= radiusKm;
}

async function requestMediaList(requestId: string) {
  const rows = await db
    .select({ id: mediaAsset.id, url: mediaAsset.url, isPrivate: mediaAsset.isPrivate, mimeType: mediaAsset.mimeType })
    .from(requestMedia)
    .innerJoin(mediaAsset, eq(mediaAsset.id, requestMedia.mediaId))
    .where(eq(requestMedia.requestId, requestId))
    .orderBy(requestMedia.sortOrder);
  const link = (m: (typeof rows)[number]) => (!m.isPrivate ? m.url : m.mimeType?.startsWith("image/") ? signedPhotoUrl(m.url) : signedUrl(m.url, 600));
  return rows.map((m) => ({ id: m.id, url: link(m), mimeType: m.mimeType }));
}

const CreateBody = t.Object({
  title: ShortText(200),
  description: t.Optional(t.String({ maxLength: 3000 })),
  partId: t.Optional(Id),
  rawPartNumber: t.Optional(t.String({ maxLength: 80 })),
  brandId: t.Optional(Id),
  brandText: t.Optional(t.String({ maxLength: 80 })),
  categoryId: t.Optional(Id),
  machineInfo: t.Optional(t.String({ maxLength: 300 })),
  quantity: t.Integer({ minimum: 1, maximum: 100000 }),
  unit: t.Optional(Unit),
  acceptableConditions: t.Optional(t.Array(Condition, { minItems: 1, maxItems: 5 })),
  acceptEquivalents: t.Optional(t.Boolean()),
  urgency: t.Optional(UrgencyT),
  neededBy: t.Optional(t.Date()),
  maxBudgetPaise: t.Optional(Paise),
  deliveryPreference: t.Optional(oneOf(["pickup", "delivery", "either"])),
  lat: t.Optional(Lat),
  lng: t.Optional(Lng),
  searchRadiusKm: t.Optional(t.Number({ minimum: 2, maximum: 300 })),
  mediaIds: t.Optional(t.Array(Id, { maxItems: 6 })),
});

export const requestsModule = new Elysia({ prefix: "/v1/requests", tags: ["Requests"] })
  .use(http)
  .use(context)

  // ============================================================ buyer side
  .post(
    "/",
    async ({ body, biz, user, ip, set }) => {
      const [{ open } = { open: 0 }] = await db
        .select({ open: sql<number>`count(*)::int` })
        .from(partRequest)
        .where(and(eq(partRequest.organizationId, biz.id), inArray(partRequest.status, ["open", "quoted"])));
      const cap = biz.profile.verificationStatus === "verified" ? OPEN_LIMIT.verified : OPEN_LIMIT.other;
      if (open >= cap) {
        throw unprocessable(
          biz.profile.verificationStatus === "verified"
            ? "Too many open requests — close some first"
            : `Unverified businesses can have ${cap} open requests. Get verified to post more.`,
        );
      }
      if (biz.profile.privateMode) assertUnnamed(biz.profile, { title: body.title, description: body.description, machineInfo: body.machineInfo });
      if ((body.lat === undefined) !== (body.lng === undefined)) throw unprocessable("Provide both lat and lng, or neither");
      if (body.neededBy && body.neededBy.getTime() < Date.now() - 60_000) throw unprocessable("neededBy is in the past");

      let catalog: typeof part.$inferSelect | undefined;
      if (body.partId) {
        [catalog] = await db.select().from(part).where(eq(part.id, body.partId));
        if (!catalog) throw unprocessable("Unknown catalog part", { field: "partId" });
      }
      if (body.mediaIds?.length) {
        const uniq = [...new Set(body.mediaIds)];
        const ok = await db
          .select({ id: mediaAsset.id, purpose: mediaAsset.purpose })
          .from(mediaAsset)
          .where(and(inArray(mediaAsset.id, uniq), eq(mediaAsset.organizationId, biz.id), inArray(mediaAsset.purpose, ["request_image", "request_audio"])));
        if (ok.length !== uniq.length) throw unprocessable("One or more attachments are invalid", { field: "mediaIds" });
        if (ok.filter((m) => m.purpose === "request_audio").length > 1) throw unprocessable("Attach only one voice note per request", { field: "mediaIds" });
      }
      const urgency = body.urgency ?? "urgent";
      const rawPn = body.rawPartNumber ?? catalog?.partNumber;
      const [req] = await db
        .insert(partRequest)
        .values({
          code: shortCode("REQ", 6),
          organizationId: biz.id,
          createdByUserId: user.id,
          title: body.title.trim(),
          description: body.description,
          partId: body.partId,
          rawPartNumber: rawPn,
          normalizedPartNumber: normalizePartNumber(rawPn),
          brandId: body.brandId ?? catalog?.brandId,
          brandText: body.brandText,
          categoryId: body.categoryId ?? catalog?.categoryId,
          machineInfo: body.machineInfo,
          quantity: body.quantity,
          unit: body.unit ?? catalog?.defaultUnit ?? "piece",
          acceptableConditions: body.acceptableConditions ?? ["new", "new_old_stock"],
          acceptEquivalents: body.acceptEquivalents ?? true,
          urgency,
          neededBy: body.neededBy,
          maxBudgetPaise: body.maxBudgetPaise,
          deliveryPreference: body.deliveryPreference ?? "either",
          lat: body.lat ?? biz.profile.lat,
          lng: body.lng ?? biz.profile.lng,
          searchRadiusKm: body.searchRadiusKm ?? DEFAULT_RADIUS[urgency],
          buyerHidden: biz.profile.privateMode,
          expiresAt: new Date(Date.now() + EXPIRY_H[urgency] * 3600_000),
        })
        .returning();
      if (body.mediaIds?.length) {
        await db.insert(requestMedia).values([...new Set(body.mediaIds)].map((mediaId, i) => ({ requestId: req!.id, mediaId, sortOrder: i })));
      }
      const matches = await broadcast(req!);
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "request.created", entityType: "request", entityId: req!.id, ip, meta: { urgency } });
      const [fresh] = await db.select().from(partRequest).where(eq(partRequest.id, req!.id));
      set.status = 201;
      return { request: strip(fresh!), inStockNearby: matches };
    },
    {
      business: { can: { request: ["create"] } },
      rateLimit: { max: 20, windowSec: 3600, scope: "request.create" },
      body: CreateBody,
      detail: { summary: "Post a part request; returns instant in-stock matches and broadcasts to suppliers" },
    },
  )

  .get(
    "/",
    async ({ query, biz }) => {
      const limit = query.limit ?? 20;
      const rows = await db
        .select()
        .from(partRequest)
        .where(
          and(
            eq(partRequest.organizationId, biz.id),
            query.status ? eq(partRequest.status, query.status) : undefined,
            query.cursor ? lt(partRequest.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(partRequest.id))
        .limit(limit + 1);
      return page(rows.map(strip), limit);
    },
    {
      business: { can: { request: ["read"] } },
      query: t.Object({ ...Pagination.properties, status: t.Optional(oneOf(["open", "quoted", "ordered", "fulfilled", "cancelled", "expired"])) }),
    },
  )

  // ============================================================ supplier side
  .get(
    "/incoming",
    async ({ query, biz }) => {
      const limit = query.limit ?? 20;
      const rows = await db
        .select({
          id: partRequest.id,
          code: partRequest.code,
          title: partRequest.title,
          rawPartNumber: partRequest.rawPartNumber,
          brandText: partRequest.brandText,
          quantity: partRequest.quantity,
          unit: partRequest.unit,
          urgency: partRequest.urgency,
          status: partRequest.status,
          neededBy: partRequest.neededBy,
          expiresAt: partRequest.expiresAt,
          createdAt: partRequest.createdAt,
          quotesCount: partRequest.quotesCount,
          reason: requestRecipient.reason,
          distanceKm: requestRecipient.distanceKm,
          matchedItemId: requestRecipient.matchedItemId,
          seenAt: requestRecipient.seenAt,
          declinedAt: requestRecipient.declinedAt,
          buyerName: organization.name,
          buyerVerified: sql<boolean>`${businessProfile.verificationStatus} = 'verified'`,
          buyerHidden: buyerIsHiddenFrom(biz.id),
          myQuoteStatus: sql<string | null>`(select q.status from quote q where q.request_id = ${partRequest.id} and q.organization_id = ${biz.id} order by q.created_at desc limit 1)`,
        })
        .from(requestRecipient)
        .innerJoin(partRequest, eq(partRequest.id, requestRecipient.requestId))
        .innerJoin(organization, eq(organization.id, partRequest.organizationId))
        .innerJoin(businessProfile, eq(businessProfile.organizationId, partRequest.organizationId))
        .where(
          and(
            eq(requestRecipient.organizationId, biz.id),
            query.all ? undefined : and(inArray(partRequest.status, ["open", "quoted"]), isNull(requestRecipient.declinedAt), sql`${partRequest.expiresAt} > now()`),
            query.cursor ? lt(partRequest.id, query.cursor) : undefined,
          ),
        )
        // Line-down first, then newest.
        .orderBy(sql`case ${partRequest.urgency} when 'line_down' then 0 when 'urgent' then 1 else 2 end`, desc(partRequest.id))
        .limit(limit + 1);
      return page(rows.map((r) => (r.buyerHidden ? { ...r, buyerName: HIDDEN_NAME.buyer, distanceKm: null } : r)), limit);
    },
    {
      business: { can: { quote: ["read"] } },
      query: t.Object({ ...Pagination.properties, all: t.Optional(t.BooleanString()) }),
      detail: { summary: "Supplier inbox: requests routed to my business" },
    },
  )

  /** Open requests near me that weren't routed to me (lets proactive suppliers find business). */
  .get(
    "/nearby",
    async ({ query, biz }) => {
      const radius = query.radiusKm ?? Math.max(biz.profile.deliveryRadiusKm, 25);
      const { lat, lng } = biz.profile;
      const dist = sql<number>`case when ${partRequest.buyerHidden} then ${cellDistanceKmSql(partRequest.lat, partRequest.lng, lat, lng)} else ${distanceKmSql(partRequest.lat, partRequest.lng, lat, lng)} end`;
      return db
        .select({
          id: partRequest.id,
          code: partRequest.code,
          title: partRequest.title,
          rawPartNumber: partRequest.rawPartNumber,
          brandText: partRequest.brandText,
          quantity: partRequest.quantity,
          unit: partRequest.unit,
          urgency: partRequest.urgency,
          categoryId: partRequest.categoryId,
          expiresAt: partRequest.expiresAt,
          quotesCount: partRequest.quotesCount,
          buyerHidden: partRequest.buyerHidden,
          distanceKm: sql<number | null>`case when ${partRequest.buyerHidden} then null else ${dist} end`,
        })
        .from(partRequest)
        .where(
          and(
            inArray(partRequest.status, ["open", "quoted"]),
            sql`${partRequest.expiresAt} > now()`,
            sql`${partRequest.organizationId} <> ${biz.id}`,
            sql`${dist} <= ${radius}`,
            query.categoryId ? eq(partRequest.categoryId, query.categoryId) : undefined,
          ),
        )
        .orderBy(sql`case ${partRequest.urgency} when 'line_down' then 0 when 'urgent' then 1 else 2 end`, dist)
        .limit(50);
    },
    {
      business: { can: { quote: ["read"] } },
      rateLimit: { max: 30, windowSec: 60, scope: "request.nearby" },
      query: t.Object({ radiusKm: t.Optional(t.Numeric({ minimum: 1, maximum: 200 })), categoryId: t.Optional(Id) }),
    },
  )

  // ============================================================ detail (buyer or supplier view)
  .get(
    "/:id",
    async ({ params, biz }) => {
      const [req] = await db.select().from(partRequest).where(eq(partRequest.id, params.id));
      if (!req) throw notFound("Request");
      const media = await requestMediaList(req.id);
      const brandName = req.brandId ? (await db.select({ name: brand.name }).from(brand).where(eq(brand.id, req.brandId)))[0]?.name : null;

      if (req.organizationId === biz.id) {
        const quotes = await db
          .select({ q: quote, sellerName: organization.name, seller: businessProfile, confirmedAt: order.confirmedAt })
          .from(quote)
          .innerJoin(organization, eq(organization.id, quote.organizationId))
          .innerJoin(businessProfile, eq(businessProfile.organizationId, quote.organizationId))
          .leftJoin(order, eq(order.quoteId, quote.id))
          .where(eq(quote.requestId, req.id))
          .orderBy(quote.etaMinutes);
        return {
          view: "buyer" as const,
          request: { ...strip(req), brandName, media },
          quotes: quotes.map((r) => {
            const substituteCheck = evaluateQuoteSubstitute({ request: req, quote: r.q });
            const hidden = sellerIsHidden({ sellerHidden: r.q.sellerHidden, confirmedAt: r.confirmedAt });
            return {
              ...quoteForBuyer(r.q, hidden),
              seller: hidden ? hiddenBusiness("seller", r.seller) : publicBusiness(r.seller, { name: r.sellerName, logo: null, slug: "" }),
              distanceKm: hidden ? null : haversineKm(req.lat, req.lng, r.seller.lat, r.seller.lng),
              requiresApproval: substituteCheck.requiresApproval,
              substituteCheck,
            };
          }),
        };
      }

      if (!(await supplierCanSee(req, biz))) throw notFound("Request");
      await db
        .update(requestRecipient)
        .set({ seenAt: new Date() })
        .where(and(eq(requestRecipient.requestId, req.id), eq(requestRecipient.organizationId, biz.id), isNull(requestRecipient.seenAt)));
      const [deal, [buyer], [myQuote], [rec]] = await Promise.all([
        dealState(req.id, biz.id),
        db
          .select({ p: businessProfile, org: { name: organization.name, logo: organization.logo, slug: organization.slug } })
          .from(businessProfile)
          .innerJoin(organization, eq(organization.id, businessProfile.organizationId))
          .where(eq(businessProfile.organizationId, req.organizationId)),
        db.select().from(quote).where(and(eq(quote.requestId, req.id), eq(quote.organizationId, biz.id))).orderBy(desc(quote.createdAt)).limit(1),
        db.select().from(requestRecipient).where(and(eq(requestRecipient.requestId, req.id), eq(requestRecipient.organizationId, biz.id))),
      ]);
      // Suppliers see the request but not the buyer's budget ceiling or exact coordinates.
      const { maxBudgetPaise, lat, lng, searchVector, organizationId, createdByUserId, ...safe } = req;
      const hidden = req.buyerHidden && !deal.placed;
      const distanceKm = hidden ? null : haversineKm(lat, lng, biz.profile.lat, biz.profile.lng);
      return {
        view: "supplier" as const,
        request: {
          ...safe,
          ...(hidden ? {} : { organizationId, createdByUserId }),
          buyerHidden: hidden,
          brandName,
          // A link can name the buyer too: by its id in folders from before lib/upload-folder.ts, or by "asha-forge-bearing.jpg".
          media: hidden && buyer ? media.filter((m) => !m.url.includes(organizationId) && !identifies(decodeURIComponent(new URL(m.url).pathname), buyer.p)) : media,
          distanceKm,
          // Stands in for the distance, so a supplier can still price delivery to a buyer it can't place.
          inDeliveryArea: biz.profile.offersDelivery ? withinReachOf(req, biz.profile, biz.profile.deliveryRadiusKm) : null,
        },
        buyer: !buyer ? null : hidden ? hiddenBusiness("buyer", buyer.p) : publicBusiness(buyer.p, buyer.org),
        myQuote: myQuote ? quoteForSeller(myQuote, hidden) : null,
        // The match score is partly distance, so it would give away the exact one.
        routing: rec && hidden ? { ...rec, distanceKm, matchScore: null } : (rec ?? null),
      };
    },
    { business: { can: { request: ["read"] } }, params: t.Object({ id: Id }) },
  )

  .get(
    "/:id/matches",
    async ({ params, biz }) => {
      const req = await loadOwn(params.id, biz.id);
      return findStock({
        text: [req.title, req.brandText].filter(Boolean).join(" "),
        partNumber: req.rawPartNumber,
        partId: req.partId,
        lat: req.lat,
        lng: req.lng,
        radiusKm: req.searchRadiusKm,
        conditions: req.acceptableConditions,
        excludeOrgId: biz.id,
      });
    },
    { business: { can: { request: ["read"] } }, rateLimit: { max: 30, windowSec: 60, scope: "request.matches" }, params: t.Object({ id: Id }) },
  )

  .patch(
    "/:id",
    async ({ params, body, biz }) => {
      const req = await loadOwn(params.id, biz.id);
      if (!["open", "quoted"].includes(req.status)) throw conflict("Only open requests can be edited");
      if (req.buyerHidden) assertUnnamed(biz.profile, { title: body.title, description: body.description, machineInfo: body.machineInfo });
      const patch: Partial<typeof partRequest.$inferInsert> = { ...body };
      if (body.rawPartNumber !== undefined) patch.normalizedPartNumber = normalizePartNumber(body.rawPartNumber);
      const [u] = await db.update(partRequest).set(patch).where(eq(partRequest.id, req.id)).returning();
      return strip(u!);
    },
    {
      business: { can: { request: ["update"] } },
      params: t.Object({ id: Id }),
      body: t.Partial(
        t.Object({
          title: ShortText(200),
          description: t.String({ maxLength: 3000 }),
          rawPartNumber: t.String({ maxLength: 80 }),
          brandText: t.String({ maxLength: 80 }),
          machineInfo: t.String({ maxLength: 300 }),
          quantity: t.Integer({ minimum: 1, maximum: 100000 }),
          neededBy: t.Date(),
          maxBudgetPaise: Paise,
          acceptableConditions: t.Array(Condition, { minItems: 1, maxItems: 5 }),
        }),
      ),
    },
  )

  /** Widen the search radius and re-broadcast to newly reachable suppliers. */
  .post(
    "/:id/widen",
    async ({ params, body, biz }) => {
      const req = await loadOwn(params.id, biz.id);
      if (!["open", "quoted"].includes(req.status)) throw conflict("Request is closed");
      if (body.radiusKm <= req.searchRadiusKm) throw unprocessable("New radius must be larger than the current one");
      // Manual widen: alert the next wave of suppliers in the new radius right away.
      const { stockMatches } = await dispatchWave(req, { wave: req.waveCount + 1, limit: MANUAL_WAVE_SIZE, radiusKm: body.radiusKm });
      const [fresh] = await db.select().from(partRequest).where(eq(partRequest.id, req.id));
      return { request: strip(fresh!), inStockNearby: stockMatches };
    },
    {
      business: { can: { request: ["update"] } },
      rateLimit: { max: 10, windowSec: 3600, scope: "request.widen" },
      params: t.Object({ id: Id }),
      body: t.Object({ radiusKm: t.Number({ minimum: 2, maximum: 300 }) }),
    },
  )

  .post(
    "/:id/cancel",
    async ({ params, body, biz, user }) => {
      const req = await loadOwn(params.id, biz.id);
      if (!["open", "quoted"].includes(req.status)) throw conflict(`Request is already ${req.status}`);
      await db.transaction(async (tx) => {
        await tx.update(partRequest).set({ status: "cancelled", closedReason: body.reason }).where(eq(partRequest.id, req.id));
        await tx.update(quote).set({ status: "expired", rejectionReason: "Request cancelled by buyer" }).where(and(eq(quote.requestId, req.id), eq(quote.status, "submitted")));
      });
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "request.cancelled", entityType: "request", entityId: req.id, meta: { reason: body.reason } });
      return { ok: true };
    },
    {
      business: { can: { request: ["cancel"] } },
      params: t.Object({ id: Id }),
      body: t.Object({ reason: oneOf(["found_elsewhere", "repaired_in_house", "no_longer_needed", "wrong_details", "other"]) }),
    },
  )

  /** Supplier: "we don't have it" — removes from inbox, and tells us not to keep routing similar requests blindly. */
  .post(
    "/:id/decline",
    async ({ params, body, biz }) => {
      const r = await db
        .update(requestRecipient)
        .set({ declinedAt: new Date(), declineReason: body.reason })
        .where(and(eq(requestRecipient.requestId, params.id), eq(requestRecipient.organizationId, biz.id)))
        .returning();
      if (!r.length) throw forbidden("This request was not sent to your business");
      return { ok: true };
    },
    {
      business: { can: { quote: ["create"] } },
      params: t.Object({ id: Id }),
      body: t.Object({ reason: oneOf(["not_in_stock", "dont_deal_in_this", "too_far", "other"]) }),
    },
  );
