/**
 * Business onboarding + KYB (Know Your Business).
 *
 * A business is a Better Auth organization + a business_profile row carrying its
 * legal identity (GSTIN / PAN / Udyam), address and geo-location. Verification is a
 * human review of uploaded documents by Spare Setu staff (see modules/admin.ts).
 */
import { Elysia, t } from "elysia";
import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm";
import { db } from "../db";
import {
  brand,
  businessBrand,
  businessCategory,
  businessProfile,
  industrialArea,
  legalAcceptance,
  mediaAsset,
  member,
  order,
  organization,
  partCategory,
  verificationDocument,
  user as userTable,
} from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { auth } from "../lib/auth";
import { audit } from "../lib/audit";
import { env } from "../config/env";
import { badRequest, conflict, notFound, unprocessable, AppError } from "../lib/errors";
import { normalizeIndianMobile, normalizePan, normalizeUdyam, PINCODE_RE, STATE_BY_CODE, validateGstin } from "../lib/validators/india";
import { slugify } from "../lib/parts";
import { businessRoles, type BusinessRole } from "../lib/permissions";
import { Id, Lat, Lng, PaymentTermsT, ShortText, oneOf } from "./_shared";

const BusinessTypeT = oneOf(["manufacturer", "dealer", "distributor", "repair_shop", "oem_service_center"]);
const ConstitutionT = oneOf(["proprietorship", "partnership", "llp", "private_limited", "public_limited", "huf", "cooperative", "other"]);
const Hours = t.Record(t.String(), t.Union([t.Null(), t.Tuple([t.String({ pattern: "^[0-2][0-9]:[0-5][0-9]$" }), t.String({ pattern: "^[0-2][0-9]:[0-5][0-9]$" })])]));

const ProfileFields = {
  businessType: BusinessTypeT,
  legalName: ShortText(200),
  tradeName: t.Optional(ShortText(200)),
  constitution: ConstitutionT,
  gstin: t.Optional(t.String({ minLength: 15, maxLength: 15 })),
  pan: t.Optional(t.String({ minLength: 10, maxLength: 10 })),
  udyamNumber: t.Optional(t.String({ maxLength: 19 })),
  addressLine1: ShortText(200),
  addressLine2: t.Optional(t.String({ maxLength: 200 })),
  landmark: t.Optional(t.String({ maxLength: 120 })),
  city: ShortText(80),
  district: ShortText(80),
  /** Required only when there is no GSTIN (state is otherwise derived from it). */
  stateCode: t.Optional(t.String({ pattern: "^[0-9]{2}$" })),
  pincode: t.String({ pattern: "^[1-9][0-9]{5}$" }),
  lat: Lat,
  lng: Lng,
  industrialAreaId: t.Optional(Id),
  contactPhone: t.String({ maxLength: 20 }),
  contactEmail: t.String({ format: "email", maxLength: 200 }),
  website: t.Optional(t.String({ format: "uri", maxLength: 200 })),
  description: t.Optional(t.String({ maxLength: 2000 })),
  operatingHours: t.Optional(Hours),
  offersPickup: t.Optional(t.Boolean()),
  offersDelivery: t.Optional(t.Boolean()),
  deliveryRadiusKm: t.Optional(t.Number({ minimum: 0, maximum: 200 })),
  acceptsRequests: t.Optional(t.Boolean()),
  /** Hide the name and stock from other businesses (lib/privacy.ts). Applies to new requests and offers. */
  privateMode: t.Optional(t.Boolean()),
  defaultPaymentTerms: t.Optional(PaymentTermsT),
};

type ProfileInput = { [K in keyof typeof ProfileFields]?: any };

/** Validate + normalise legal identifiers. Returns DB-ready fields. */
function normaliseIdentity(b: ProfileInput, existing?: typeof businessProfile.$inferSelect) {
  const out: Partial<typeof businessProfile.$inferInsert> = {};
  if (b.gstin !== undefined) {
    const g = validateGstin(b.gstin);
    if (!g.ok) throw unprocessable(g.reason, { field: "gstin" });
    out.gstin = g.gstin;
    out.pan = g.pan; // PAN is embedded in GSTIN; trust that over user input
    out.stateCode = g.stateCode;
    if (b.pan && normalizePan(b.pan) !== g.pan) throw unprocessable("PAN does not match the PAN inside the GSTIN", { field: "pan" });
  } else if (b.pan !== undefined) {
    const p = normalizePan(b.pan);
    if (!p) throw unprocessable("PAN format is invalid", { field: "pan" });
    out.pan = p;
  }
  if (b.udyamNumber !== undefined) {
    const u = normalizeUdyam(b.udyamNumber);
    if (!u) throw unprocessable("Udyam number must look like UDYAM-MH-20-0012345", { field: "udyamNumber" });
    out.udyamNumber = u;
  }
  if (b.stateCode !== undefined && !out.stateCode) out.stateCode = b.stateCode;
  const stateCode = out.stateCode ?? existing?.stateCode;
  if (!stateCode) throw unprocessable("stateCode is required when GSTIN is not provided", { field: "stateCode" });
  if (b.stateCode && out.gstin && b.stateCode !== out.stateCode) throw unprocessable("Address state does not match GSTIN state", { field: "stateCode" });
  const stateName = STATE_BY_CODE[stateCode];
  if (!stateName) throw unprocessable("Unsupported state code", { field: "stateCode" });
  out.state = stateName;
  out.stateCode = stateCode;
  if (b.contactPhone !== undefined) {
    const ph = normalizeIndianMobile(b.contactPhone);
    if (!ph) throw unprocessable("Enter a valid Indian mobile number", { field: "contactPhone" });
    out.contactPhone = ph;
  }
  if (b.pincode !== undefined && !PINCODE_RE.test(b.pincode)) throw unprocessable("Invalid pincode", { field: "pincode" });
  return out;
}

const LEGAL_FIELDS = ["legalName", "constitution", "gstin", "pan", "udyamNumber", "addressLine1", "pincode"] as const;

/** Public view of a business. Never exposes PAN, phone or email to strangers. */
export function publicBusiness(p: typeof businessProfile.$inferSelect, org: { name: string; logo: string | null; slug: string }) {
  return {
    id: p.organizationId,
    name: org.name,
    slug: org.slug,
    logo: org.logo,
    businessType: p.businessType,
    tradeName: p.tradeName,
    legalName: p.legalName,
    city: p.city,
    district: p.district,
    state: p.state,
    pincode: p.pincode,
    industrialAreaId: p.industrialAreaId,
    hasGstin: !!p.gstin,
    gstinMasked: p.gstin ? `${p.gstin.slice(0, 2)}XXXXX${p.gstin.slice(7, 11)}XXXX` : null,
    isMsme: !!p.udyamNumber,
    verificationStatus: p.verificationStatus,
    verifiedAt: p.verifiedAt,
    offersPickup: p.offersPickup,
    offersDelivery: p.offersDelivery,
    deliveryRadiusKm: p.deliveryRadiusKm,
    operatingHours: p.operatingHours,
    description: p.description,
    rating: { avg: Number(p.ratingAvg), count: p.ratingCount },
    ordersCompleted: p.ordersCompleted,
    medianResponseMinutes: p.medianResponseMinutes,
    memberSince: p.createdAt,
  };
}

/** Has `them` already been named to `me` by an order? If so its profile is no secret any more. */
async function haveDealt(me: string, them: string) {
  const [o] = await db
    .select({ id: order.id })
    .from(order)
    .where(
      or(
        and(eq(order.sellerOrganizationId, me), eq(order.buyerOrganizationId, them)),
        and(eq(order.buyerOrganizationId, me), eq(order.sellerOrganizationId, them), or(eq(order.sellerHidden, false), isNotNull(order.confirmedAt))),
      ),
    )
    .limit(1);
  return !!o;
}

async function setCategories(orgId: string, ids: string[]) {
  const uniq = [...new Set(ids)];
  if (uniq.length) {
    const found = await db.select({ id: partCategory.id }).from(partCategory).where(inArray(partCategory.id, uniq));
    if (found.length !== uniq.length) throw unprocessable("Unknown category id", { field: "categoryIds" });
  }
  await db.delete(businessCategory).where(eq(businessCategory.organizationId, orgId));
  if (uniq.length) await db.insert(businessCategory).values(uniq.map((categoryId) => ({ organizationId: orgId, categoryId })));
}

export const businessModule = new Elysia({ prefix: "/v1/businesses", tags: ["Businesses"] })
  .use(http)
  .use(context)

  // ------------------------------------------------------------ create
  .post(
    "/",
    async ({ body, user, request, ip, set }) => {
      if (!body.acceptTerms) throw badRequest("You must accept the Terms of Service and Seller Agreement");
      const identity = normaliseIdentity(body);
      if (body.industrialAreaId) {
        const [a] = await db.select({ id: industrialArea.id }).from(industrialArea).where(eq(industrialArea.id, body.industrialAreaId));
        if (!a) throw unprocessable("Unknown industrial area", { field: "industrialAreaId" });
      }
      if (identity.gstin) {
        const [dupe] = await db.select({ id: businessProfile.organizationId }).from(businessProfile).where(eq(businessProfile.gstin, identity.gstin));
        if (dupe) throw conflict("A business with this GSTIN is already registered. Ask its owner to invite you.");
      }

      const displayName = body.tradeName ?? body.legalName;
      const slug = `${slugify(displayName)}-${Bun.randomUUIDv7().slice(-6)}`;
      const org = await auth.api.createOrganization({ headers: request.headers, body: { name: displayName, slug, keepCurrentActiveOrganization: false } });
      if (!org) throw new AppError(500, "ORG_CREATE_FAILED", "Could not create business");

      try {
        const [profile] = await db
          .insert(businessProfile)
          .values({
            organizationId: org.id,
            businessType: body.businessType,
            legalName: body.legalName.trim(),
            tradeName: body.tradeName?.trim(),
            constitution: body.constitution,
            addressLine1: body.addressLine1.trim(),
            addressLine2: body.addressLine2?.trim(),
            landmark: body.landmark?.trim(),
            city: body.city.trim(),
            district: body.district.trim(),
            pincode: body.pincode,
            lat: body.lat,
            lng: body.lng,
            industrialAreaId: body.industrialAreaId,
            contactEmail: body.contactEmail.toLowerCase(),
            website: body.website,
            description: body.description,
            operatingHours: body.operatingHours,
            offersPickup: body.offersPickup ?? true,
            offersDelivery: body.offersDelivery ?? false,
            deliveryRadiusKm: body.deliveryRadiusKm ?? 15,
            acceptsRequests: body.acceptsRequests ?? true,
            // A factory's neighbours are its rivals; dealers and repair shops want to be found.
            privateMode: body.privateMode ?? body.businessType === "manufacturer",
            defaultPaymentTerms: body.defaultPaymentTerms ?? "cash_on_delivery",
            ...(identity as Required<Pick<typeof identity, "state" | "stateCode" | "contactPhone">>),
          })
          .returning();
        if (body.categoryIds?.length) await setCategories(org.id, body.categoryIds);
        await db
          .insert(legalAcceptance)
          .values(
            (["terms_of_service", "privacy_policy", "seller_agreement"] as const).map((document) => ({
              userId: user.id,
              organizationId: org.id,
              document,
              version: env.termsVersion,
              ipAddress: ip,
              userAgent: request.headers.get("user-agent")?.slice(0, 300),
            })),
          )
          .onConflictDoNothing();
        await audit({ actorUserId: user.id, organizationId: org.id, action: "business.created", entityType: "business", entityId: org.id, ip });
        set.status = 201;
        return { business: profile, organization: org };
      } catch (e) {
        // Compensate: don't leave an organization without a profile.
        await db.delete(organization).where(eq(organization.id, org.id));
        throw e;
      }
    },
    {
      auth: true,
      rateLimit: { max: 5, windowSec: 3600, scope: "business.create" },
      body: t.Object({
        ...ProfileFields,
        categoryIds: t.Optional(t.Array(Id, { maxItems: 50 })),
        acceptTerms: t.Boolean(),
      }),
      detail: { summary: "Register a business (factory, dealer, repair shop)" },
    },
  )

  // ------------------------------------------------------------ list my businesses
  .get(
    "/mine",
    async ({ user }) => {
      const rows = await db
        .select({ org: organization, role: member.role, profile: businessProfile })
        .from(member)
        .innerJoin(organization, eq(organization.id, member.organizationId))
        .leftJoin(businessProfile, eq(businessProfile.organizationId, organization.id))
        .where(eq(member.userId, user.id));
      return rows.map((r) => ({
        id: r.org.id,
        name: r.org.name,
        logo: r.org.logo,
        role: r.role,
        verificationStatus: r.profile?.verificationStatus ?? null,
        profileComplete: !!r.profile,
        acceptsRequests: r.profile?.acceptsRequests ?? null,
        privateMode: r.profile?.privateMode ?? null,
      }));
    },
    { auth: true },
  )

  // ------------------------------------------------------------ current business (full, private)
  .get(
    "/me",
    async ({ biz }) => {
      const [cats, brands, docs] = await Promise.all([
        db.select({ id: partCategory.id, name: partCategory.name }).from(businessCategory).innerJoin(partCategory, eq(partCategory.id, businessCategory.categoryId)).where(eq(businessCategory.organizationId, biz.id)),
        db.select({ id: brand.id, name: brand.name, isAuthorisedDealer: businessBrand.isAuthorisedDealer, authorisationVerified: businessBrand.authorisationVerified }).from(businessBrand).innerJoin(brand, eq(brand.id, businessBrand.brandId)).where(eq(businessBrand.organizationId, biz.id)),
        db.select({ id: verificationDocument.id, documentType: verificationDocument.documentType, status: verificationDocument.status, reviewerNote: verificationDocument.reviewerNote, createdAt: verificationDocument.createdAt }).from(verificationDocument).where(eq(verificationDocument.organizationId, biz.id)).orderBy(desc(verificationDocument.createdAt)),
      ]);
      const role = biz.role;
      const permissions = Object.fromEntries(
        Object.entries(businessRoles[role.split(",")[0] as BusinessRole]?.statements ?? {}).map(([k, v]) => [k, v]),
      );
      return { profile: biz.profile, role, permissions, categories: cats, brands, documents: docs };
    },
    { business: true },
  )

  // ------------------------------------------------------------ update profile
  .patch(
    "/me",
    async ({ body, biz, user, ip }) => {
      const identity = normaliseIdentity(body, biz.profile);
      const patch: Partial<typeof businessProfile.$inferInsert> = { ...body, ...identity } as any;
      delete (patch as any).stateCode;
      if (identity.stateCode) patch.stateCode = identity.stateCode;
      if (patch.contactEmail) patch.contactEmail = patch.contactEmail.toLowerCase();

      // Changing legal identity of a verified business sends it back for review.
      const legalChanged = LEGAL_FIELDS.some((f) => (body as any)[f] !== undefined && (patch as any)[f] !== (biz.profile as any)[f]);
      if (legalChanged && biz.profile.verificationStatus === "verified") {
        patch.verificationStatus = "pending";
        patch.verificationSubmittedAt = new Date();
        patch.verificationNote = "Legal details changed — re-verification required";
      }
      const [updated] = await db.update(businessProfile).set(patch).where(eq(businessProfile.organizationId, biz.id)).returning();
      const nextName =
        body.tradeName !== undefined
          ? (body.tradeName ?? body.legalName ?? biz.profile.legalName)
          : body.legalName !== undefined
            ? body.legalName
            : undefined;
      if (nextName) {
        await db.update(organization).set({ name: nextName }).where(eq(organization.id, biz.id));
      }
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "business.updated", entityType: "business", entityId: biz.id, ip, meta: { fields: Object.keys(body), legalChanged } });
      return updated;
    },
    {
      business: { can: { business: ["update"] } },
      // Optional text fields may be cleared with null (e.g. remove a website or description).
      body: t.Partial(
        t.Object({
          ...ProfileFields,
          tradeName: t.Optional(t.Union([ShortText(200), t.Null()])),
          addressLine2: t.Optional(t.Union([t.String({ maxLength: 200 }), t.Null()])),
          landmark: t.Optional(t.Union([t.String({ maxLength: 120 }), t.Null()])),
          website: t.Optional(t.Union([t.String({ format: "uri", maxLength: 200 }), t.Null()])),
          description: t.Optional(t.Union([t.String({ maxLength: 2000 }), t.Null()])),
        }),
      ),
    },
  )

  .put(
    "/me/categories",
    async ({ body, biz }) => {
      await setCategories(biz.id, body.categoryIds);
      return { ok: true };
    },
    { business: { can: { business: ["update"] } }, body: t.Object({ categoryIds: t.Array(Id, { maxItems: 50 }) }) },
  )

  .put(
    "/me/brands",
    async ({ body, biz }) => {
      const ids = [...new Set(body.brands.map((b) => b.brandId))];
      if (ids.length) {
        const found = await db.select({ id: brand.id }).from(brand).where(inArray(brand.id, ids));
        if (found.length !== ids.length) throw unprocessable("Unknown brand id");
      }
      await db.transaction(async (tx) => {
        // Keep previously verified authorisations for brands that stay.
        const existing = await tx.select().from(businessBrand).where(eq(businessBrand.organizationId, biz.id));
        await tx.delete(businessBrand).where(eq(businessBrand.organizationId, biz.id));
        if (body.brands.length)
          await tx.insert(businessBrand).values(
            body.brands.map((b) => {
              const prev = existing.find((e) => e.brandId === b.brandId);
              return {
                organizationId: biz.id,
                brandId: b.brandId,
                isAuthorisedDealer: b.isAuthorisedDealer ?? false,
                authorisationVerified: !!(prev?.authorisationVerified && (b.isAuthorisedDealer ?? false)),
              };
            }),
          );
      });
      return { ok: true };
    },
    {
      business: { can: { business: ["update"] } },
      body: t.Object({ brands: t.Array(t.Object({ brandId: Id, isAuthorisedDealer: t.Optional(t.Boolean()) }), { maxItems: 100 }) }),
    },
  )

  // ------------------------------------------------------------ KYB documents
  .post(
    "/me/documents",
    async ({ body, biz, user, set }) => {
      const [media] = await db
        .select()
        .from(mediaAsset)
        .where(and(eq(mediaAsset.id, body.mediaId), eq(mediaAsset.organizationId, biz.id), eq(mediaAsset.purpose, "verification_doc")));
      if (!media) throw notFound("Uploaded document");
      let documentNumber = body.documentNumber?.trim().toUpperCase();
      if (body.documentType === "gst_certificate") {
        if (!biz.profile.gstin) throw unprocessable("Add your GSTIN to the profile before uploading the GST certificate");
        documentNumber = biz.profile.gstin;
      }
      if (body.documentType === "udyam_certificate") {
        const u = documentNumber ? normalizeUdyam(documentNumber) : biz.profile.udyamNumber;
        if (!u) throw unprocessable("Valid Udyam number required");
        documentNumber = u;
      }
      const [doc] = await db
        .insert(verificationDocument)
        .values({ organizationId: biz.id, documentType: body.documentType, documentNumber, mediaId: media.id, uploadedByUserId: user.id })
        .returning();
      set.status = 201;
      return doc;
    },
    {
      business: { can: { business: ["submit_verification"] } },
      rateLimit: { max: 20, windowSec: 3600, scope: "kyb.doc" },
      body: t.Object({
        documentType: oneOf(["gst_certificate", "udyam_certificate", "pan_card", "shop_establishment", "factory_license", "cancelled_cheque", "other"]),
        documentNumber: t.Optional(t.String({ maxLength: 40 })),
        mediaId: Id,
      }),
    },
  )

  .post(
    "/me/verification",
    async ({ biz, user, ip }) => {
      const st = biz.profile.verificationStatus;
      if (st === "verified") throw conflict("Business is already verified");
      if (st === "pending") throw conflict("Verification is already under review");
      const docs = await db.select({ type: verificationDocument.documentType, status: verificationDocument.status }).from(verificationDocument).where(eq(verificationDocument.organizationId, biz.id));
      const live = docs.filter((d) => d.status !== "rejected").map((d) => d.type);
      // Minimum proof of existence: GST certificate, OR Udyam certificate, OR PAN + shop/factory licence.
      const sufficient =
        live.includes("gst_certificate") ||
        live.includes("udyam_certificate") ||
        (live.includes("pan_card") && (live.includes("shop_establishment") || live.includes("factory_license")));
      if (!sufficient) {
        throw unprocessable("Upload a GST certificate, a Udyam certificate, or a PAN card together with a shop/factory licence");
      }
      await db
        .update(businessProfile)
        .set({ verificationStatus: "pending", verificationSubmittedAt: new Date(), verificationNote: null })
        .where(eq(businessProfile.organizationId, biz.id));
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "business.verification_submitted", entityType: "business", entityId: biz.id, ip });
      return { status: "pending" };
    },
    { business: { can: { business: ["submit_verification"] } } },
  )

  // ------------------------------------------------------------ public profile
  .get(
    "/:id",
    async ({ params, biz }) => {
      const [row] = await db
        .select({ p: businessProfile, org: { name: organization.name, logo: organization.logo, slug: organization.slug } })
        .from(businessProfile)
        .innerJoin(organization, eq(organization.id, businessProfile.organizationId))
        .where(eq(businessProfile.organizationId, params.id));
      if (!row || row.p.verificationStatus === "suspended") throw notFound("Business");
      if (row.p.privateMode && params.id !== biz.id && !(await haveDealt(biz.id, params.id))) throw notFound("Business");
      const [cats, brands] = await Promise.all([
        db.select({ id: partCategory.id, name: partCategory.name }).from(businessCategory).innerJoin(partCategory, eq(partCategory.id, businessCategory.categoryId)).where(eq(businessCategory.organizationId, params.id)),
        db.select({ id: brand.id, name: brand.name, authorisedDealer: businessBrand.authorisationVerified }).from(businessBrand).innerJoin(brand, eq(brand.id, businessBrand.brandId)).where(eq(businessBrand.organizationId, params.id)),
      ]);
      return { ...publicBusiness(row.p, row.org), categories: cats, brands, viewerIsMember: biz.id === params.id };
    },
    { business: true, params: t.Object({ id: Id }) },
  )

  // ------------------------------------------------------------ team helpers (invites themselves go through /api/auth/organization/*)
  .get(
    "/me/members",
    async ({ biz }) => {
      return db
        .select({ memberId: member.id, userId: userTable.id, name: userTable.name, email: userTable.email, role: member.role, joinedAt: member.createdAt })
        .from(member)
        .innerJoin(userTable, eq(userTable.id, member.userId))
        .where(eq(member.organizationId, biz.id));
    },
    { business: true },
  )
  .get("/roles", () =>
    Object.fromEntries(Object.entries(businessRoles).map(([name, r]) => [name, r.statements])),
  );

