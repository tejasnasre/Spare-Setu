/**
 * Reference data (areas, categories, enums) and the shared parts catalog.
 * The catalog is optional enrichment: listings and requests work without it,
 * but linking to a catalog part makes matching exact (incl. cross-brand equivalents).
 */
import { Elysia, t } from "elysia";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "../db";
import { brand, industrialArea, part, partAlias, partCategory } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { normalizePartNumber, slugify, toTsQuery } from "../lib/parts";
import { conflict, notFound } from "../lib/errors";
import { Id, ShortText, Unit, oneOf } from "./_shared";

let categoryCache: { at: number; data: unknown } | null = null;

export const metaModule = new Elysia({ prefix: "/v1/meta", tags: ["Meta"] })
  .use(http)
  .get("/areas", () => db.select().from(industrialArea).orderBy(desc(industrialArea.isLive), asc(industrialArea.name)), {
    detail: { summary: "Industrial areas (launch geography)" },
  })
  .get("/categories", async ({ set }) => {
    set.headers["cache-control"] = "public, max-age=300";
    if (categoryCache && Date.now() - categoryCache.at < 5 * 60_000) return categoryCache.data;
    const rows = await db.select().from(partCategory).orderBy(asc(partCategory.sortOrder), asc(partCategory.name));
    const byParent = new Map<string | null, typeof rows>();
    for (const r of rows) byParent.set(r.parentId, [...(byParent.get(r.parentId) ?? []), r]);
    const build = (pid: string | null): unknown[] => (byParent.get(pid) ?? []).map((c) => ({ ...c, children: build(c.id) }));
    const data = build(null);
    categoryCache = { at: Date.now(), data };
    return data;
  })
  .get("/enums", ({ set }) => {
    set.headers["cache-control"] = "public, max-age=3600";
    return {
      businessTypes: { manufacturer: "Factory / manufacturer", dealer: "Dealer", distributor: "Distributor", repair_shop: "Repair shop", oem_service_center: "OEM service centre" },
      conditions: { new: "New (sealed)", new_old_stock: "New old stock (unused surplus)", refurbished: "Refurbished", used_working: "Used – working", for_repair: "For repair / parts" },
      urgencies: { line_down: "Line down – need now", urgent: "Urgent – within 24h", planned: "Planned" },
      units: ["piece", "set", "pair", "metre", "kg", "litre", "box", "roll"],
      gstRates: [0, 0.25, 3, 5, 12, 18, 28],
      paymentTerms: { advance: "Advance", cash_on_delivery: "Cash on delivery", upi_on_delivery: "UPI on delivery", credit_7: "7-day credit", credit_15: "15-day credit", credit_30: "30-day credit" },
      fulfilmentModes: { pickup: "Buyer picks up", seller_delivery: "Seller delivers", third_party_courier: "Courier / porter" },
    };
  });

export const catalogModule = new Elysia({ prefix: "/v1/catalog", tags: ["Catalog"] })
  .use(http)
  .use(context)
  .get(
    "/brands",
    ({ query }) =>
      db
        .select({ id: brand.id, name: brand.name, slug: brand.slug, isVerified: brand.isVerified })
        .from(brand)
        .where(query.q ? or(ilike(brand.name, `${query.q.replace(/[%_]/g, "")}%`), sql`${brand.name} % ${query.q}`) : undefined)
        .orderBy(desc(brand.isVerified), asc(brand.name))
        .limit(30),
    { auth: true, query: t.Object({ q: t.Optional(t.String({ maxLength: 60 })) }) },
  )
  .post(
    "/brands",
    async ({ body, set }) => {
      const slug = slugify(body.name);
      const [existing] = await db.select().from(brand).where(eq(brand.slug, slug));
      if (existing) return existing;
      const [b] = await db.insert(brand).values({ name: body.name.trim(), slug }).returning();
      set.status = 201;
      return b;
    },
    { business: true, rateLimit: { max: 20, windowSec: 3600, scope: "brand.create" }, body: t.Object({ name: ShortText(80) }) },
  )
  .get(
    "/parts",
    async ({ query }) => {
      const n = normalizePartNumber(query.q);
      const tsq = toTsQuery(query.q);
      const score = sql<number>`greatest(
        case when ${part.normalizedPartNumber} = ${n} then 1.0 else 0 end,
        coalesce(similarity(${part.normalizedPartNumber}, ${n ?? ""}), 0),
        coalesce((select max(similarity(a.normalized_alias, ${n ?? ""})) from part_alias a where a.part_id = ${part.id}), 0),
        ${tsq ? sql`ts_rank(${part.searchVector}, to_tsquery('simple', ${tsq}))` : sql`0`}
      )`;
      const match = or(
        n ? sql`${part.normalizedPartNumber} % ${n}` : undefined,
        n ? sql`${part.normalizedPartNumber} like ${n + "%"}` : undefined,
        n ? sql`exists (select 1 from part_alias a where a.part_id = ${part.id} and (a.normalized_alias % ${n} or a.normalized_alias like ${n + "%"}))` : undefined,
        tsq ? sql`${part.searchVector} @@ to_tsquery('simple', ${tsq})` : undefined,
      );
      return db
        .select({
          id: part.id,
          name: part.name,
          partNumber: part.partNumber,
          brandId: part.brandId,
          brandName: brand.name,
          categoryId: part.categoryId,
          isVerified: part.isVerified,
          score,
        })
        .from(part)
        .leftJoin(brand, eq(brand.id, part.brandId))
        .where(and(match, query.categoryId ? eq(part.categoryId, query.categoryId) : undefined, query.brandId ? eq(part.brandId, query.brandId) : undefined))
        .orderBy(sql`${score} desc`)
        .limit(25);
    },
    {
      auth: true,
      rateLimit: { max: 120, windowSec: 60, scope: "catalog.search" },
      query: t.Object({ q: t.String({ minLength: 2, maxLength: 80 }), categoryId: t.Optional(Id), brandId: t.Optional(Id) }),
    },
  )
  .get(
    "/parts/:id",
    async ({ params }) => {
      const [p] = await db.select().from(part).where(eq(part.id, params.id));
      if (!p) throw notFound("Part");
      const aliases = await db.select({ alias: partAlias.alias, kind: partAlias.kind }).from(partAlias).where(eq(partAlias.partId, p.id));
      const { searchVector, createdByUserId, ...rest } = p; // who added a part says who uses it
      return { ...rest, aliases };
    },
    { auth: true, params: t.Object({ id: Id }) },
  )
  /** Any business can suggest a catalog part; staff verify it later. */
  .post(
    "/parts",
    async ({ body, user, set }) => {
      const n = normalizePartNumber(body.partNumber);
      if (!n) throw conflict("Part number is too short");
      const [dupe] = await db
        .select({ id: part.id })
        .from(part)
        .where(and(eq(part.normalizedPartNumber, n), body.brandId ? eq(part.brandId, body.brandId) : sql`${part.brandId} is null`));
      if (dupe) throw conflict("This part already exists in the catalog", { partId: dupe.id });
      const [p] = await db
        .insert(part)
        .values({
          name: body.name.trim(),
          partNumber: body.partNumber.trim(),
          normalizedPartNumber: n,
          brandId: body.brandId,
          categoryId: body.categoryId,
          description: body.description,
          specs: body.specs ?? {},
          hsnCode: body.hsnCode,
          defaultUnit: body.defaultUnit ?? "piece",
          createdByUserId: user.id,
        })
        .returning({ id: part.id });
      if (body.aliases?.length) {
        const rows = body.aliases
          .map((a) => ({ partId: p!.id, alias: a.alias.trim(), normalizedAlias: normalizePartNumber(a.alias) ?? a.alias.toUpperCase(), kind: a.kind }))
          .filter((a) => a.normalizedAlias.length >= 2);
        if (rows.length) await db.insert(partAlias).values(rows).onConflictDoNothing();
      }
      set.status = 201;
      return p;
    },
    {
      business: true,
      rateLimit: { max: 30, windowSec: 3600, scope: "part.create" },
      body: t.Object({
        name: ShortText(200),
        partNumber: ShortText(80),
        brandId: t.Optional(Id),
        categoryId: t.Optional(Id),
        description: t.Optional(t.String({ maxLength: 2000 })),
        specs: t.Optional(t.Record(t.String({ maxLength: 40 }), t.Union([t.String({ maxLength: 120 }), t.Number(), t.Boolean()]))),
        hsnCode: t.Optional(t.String({ pattern: "^[0-9]{4,8}$" })),
        defaultUnit: t.Optional(Unit),
        aliases: t.Optional(t.Array(t.Object({ alias: ShortText(80), kind: oneOf(["local_name", "cross_reference", "superseded_by", "oem_number"]) }), { maxItems: 20 })),
      }),
    },
  );
