/**
 * Public browse endpoints — no auth required.
 *
 * Like e-DUKAAN: anyone can browse categories, search inventory, and view product
 * details. Login is only required for cart / ordering / requesting.
 */
import { Elysia, t } from "elysia";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "../db";
import {
  brand,
  businessProfile,
  inventoryItem,
  inventoryMedia,
  mediaAsset,
  organization,
  part,
  partAlias,
  partCategory,
} from "../db/schema";
import { http } from "../plugins/http";
import { normalizePartNumber, toTsQuery } from "../lib/parts";
import { distanceKmSql, withinBox } from "../lib/geo";
import { notFound } from "../lib/errors";
import { Id, Pagination, page } from "./_shared";
import { publicBusiness } from "./business";

function stripSearch<T extends { searchVector?: unknown }>(r: T) {
  const { searchVector, ...rest } = r;
  return rest;
}

export const browseModule = new Elysia({ prefix: "/v1/browse", tags: ["Browse"] })
  .use(http)

  // ------------------------------------------------------------ categories (tree)
  .get("/categories", async ({ set }) => {
    set.headers["cache-control"] = "public, max-age=300";
    const rows = await db.select().from(partCategory).orderBy(asc(partCategory.sortOrder), asc(partCategory.name));
    const byParent = new Map<string | null, typeof rows>();
    for (const r of rows) byParent.set(r.parentId, [...(byParent.get(r.parentId) ?? []), r]);
    const build = (pid: string | null): unknown[] =>
      (byParent.get(pid) ?? []).map((c) => ({ ...c, children: build(c.id) }));
    return build(null);
  })

  // ------------------------------------------------------------ brands
  .get(
    "/brands",
    async ({ query, set }) => {
      set.headers["cache-control"] = "public, max-age=120";
      return db
        .select({ id: brand.id, name: brand.name, slug: brand.slug, isVerified: brand.isVerified })
        .from(brand)
        .where(query.q ? sql`${brand.name} ilike ${query.q.replace(/[%_]/g, "") + "%"} or ${brand.name} % ${query.q}` : undefined)
        .orderBy(desc(brand.isVerified), asc(brand.name))
        .limit(50);
    },
    { query: t.Object({ q: t.Optional(t.String({ maxLength: 60 })) }) },
  )

  // ------------------------------------------------------------ search inventory (public)
  .get(
    "/search",
    async ({ query }) => {
      const n = normalizePartNumber(query.q);
      const tsq = toTsQuery(query.q);

      const textScore = sql<number>`greatest(
        ${n ? sql`case when ${inventoryItem.normalizedPartNumber} = ${n} then 1.0 else 0 end` : sql`0`},
        ${n ? sql`coalesce(similarity(${inventoryItem.normalizedPartNumber}, ${n}), 0)` : sql`0`},
        ${tsq ? sql`least(ts_rank(${inventoryItem.searchVector}, to_tsquery('simple', ${tsq})) * 5, 0.9)` : sql`0`},
        coalesce(similarity(${inventoryItem.title}, ${query.q}), 0) * 0.8
      )`;

      const textMatch = sql`(
        ${n ? sql`${inventoryItem.normalizedPartNumber} = ${n} or ${inventoryItem.normalizedPartNumber} % ${n} or ${inventoryItem.normalizedPartNumber} like ${n + "%"} or` : sql``}
        ${tsq ? sql`${inventoryItem.searchVector} @@ to_tsquery('simple', ${tsq}) or` : sql``}
        ${inventoryItem.title} % ${query.q} or
        ${inventoryItem.title} ilike ${"%" + query.q.replace(/[%_]/g, "") + "%"}
      )`;

      const limit = query.limit ?? 20;
      const rows = await db
        .select({
          id: inventoryItem.id,
          title: inventoryItem.title,
          rawPartNumber: inventoryItem.rawPartNumber,
          brandName: sql<string | null>`coalesce(${brand.name}, ${inventoryItem.brandText})`,
          categoryId: inventoryItem.categoryId,
          condition: inventoryItem.condition,
          available: sql<number>`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity}`,
          unit: inventoryItem.unit,
          unitPricePaise: inventoryItem.unitPricePaise,
          gstRatePercent: inventoryItem.gstRatePercent,
          sellerName: organization.name,
          sellerCity: businessProfile.city,
          sellerType: businessProfile.businessType,
          sellerVerified: sql<boolean>`${businessProfile.verificationStatus} = 'verified'`,
          sellerRating: businessProfile.ratingAvg,
          score: textScore,
        })
        .from(inventoryItem)
        .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
        .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
        .leftJoin(brand, eq(brand.id, inventoryItem.brandId))
        .where(
          and(
            eq(inventoryItem.status, "active"),
            sql`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity} >= 1`,
            query.categoryId ? eq(inventoryItem.categoryId, query.categoryId) : undefined,
            query.brandId ? eq(inventoryItem.brandId, query.brandId) : undefined,
            query.condition ? sql`${inventoryItem.condition} = ${query.condition}` : undefined,
            textMatch,
          ),
        )
        .orderBy(sql`${textScore} desc`)
        .limit(limit + 1);

      return page(rows, limit);
    },
    {
      query: t.Object({
        q: t.String({ minLength: 2, maxLength: 120 }),
        categoryId: t.Optional(Id),
        brandId: t.Optional(Id),
        condition: t.Optional(t.String({ maxLength: 20 })),
        ...Pagination.properties,
      }),
    },
  )

  // ------------------------------------------------------------ list items by category (public)
  .get(
    "/items",
    async ({ query }) => {
      const limit = query.limit ?? 20;
      const rows = await db
        .select({
          id: inventoryItem.id,
          title: inventoryItem.title,
          rawPartNumber: inventoryItem.rawPartNumber,
          brandName: sql<string | null>`coalesce(${brand.name}, ${inventoryItem.brandText})`,
          categoryId: inventoryItem.categoryId,
          condition: inventoryItem.condition,
          available: sql<number>`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity}`,
          unit: inventoryItem.unit,
          unitPricePaise: inventoryItem.unitPricePaise,
          gstRatePercent: inventoryItem.gstRatePercent,
          sellerName: organization.name,
          sellerCity: businessProfile.city,
          sellerType: businessProfile.businessType,
          sellerVerified: sql<boolean>`${businessProfile.verificationStatus} = 'verified'`,
          sellerRating: businessProfile.ratingAvg,
          createdAt: inventoryItem.createdAt,
        })
        .from(inventoryItem)
        .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
        .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
        .leftJoin(brand, eq(brand.id, inventoryItem.brandId))
        .where(
          and(
            eq(inventoryItem.status, "active"),
            sql`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity} >= 1`,
            query.categoryId ? eq(inventoryItem.categoryId, query.categoryId) : undefined,
            query.brandId ? eq(inventoryItem.brandId, query.brandId) : undefined,
            query.cursor ? sql`${inventoryItem.id} < ${query.cursor}` : undefined,
          ),
        )
        .orderBy(desc(inventoryItem.createdAt))
        .limit(limit + 1);

      return page(rows, limit);
    },
    {
      query: t.Object({
        categoryId: t.Optional(Id),
        brandId: t.Optional(Id),
        ...Pagination.properties,
      }),
    },
  )

  // ------------------------------------------------------------ item detail (public)
  .get(
    "/items/:id",
    async ({ params }) => {
      const [item] = await db
        .select()
        .from(inventoryItem)
        .where(and(eq(inventoryItem.id, params.id), eq(inventoryItem.status, "active")));
      if (!item) throw notFound("Item");

      const [seller] = await db
        .select({ p: businessProfile, org: { name: organization.name, logo: organization.logo, slug: organization.slug } })
        .from(businessProfile)
        .innerJoin(organization, eq(organization.id, businessProfile.organizationId))
        .where(eq(businessProfile.organizationId, item.organizationId));

      const media = await db
        .select({ id: mediaAsset.id, url: mediaAsset.url })
        .from(inventoryMedia)
        .innerJoin(mediaAsset, eq(mediaAsset.id, inventoryMedia.mediaId))
        .where(eq(inventoryMedia.inventoryItemId, item.id))
        .orderBy(inventoryMedia.sortOrder);

      const brandName = item.brandId
        ? (await db.select({ name: brand.name }).from(brand).where(eq(brand.id, item.brandId)))[0]?.name
        : item.brandText;

      let catalogPart: Record<string, unknown> | null = null;
      if (item.partId) {
        const [p] = await db.select().from(part).where(eq(part.id, item.partId));
        if (p) {
          const aliases = await db
            .select({ alias: partAlias.alias, kind: partAlias.kind })
            .from(partAlias)
            .where(eq(partAlias.partId, p.id));
          const { searchVector, ...rest } = p;
          catalogPart = { ...rest, aliases };
        }
      }

      let categoryName: string | null = null;
      if (item.categoryId) {
        const [c] = await db.select({ name: partCategory.name }).from(partCategory).where(eq(partCategory.id, item.categoryId));
        categoryName = c?.name ?? null;
      }

      return {
        item: {
          ...stripSearch(item),
          brandName,
          categoryName,
          available: item.quantity - item.reservedQuantity,
          media,
        },
        catalogPart,
        seller: seller ? publicBusiness(seller.p, seller.org) : null,
      };
    },
    { params: t.Object({ id: Id }) },
  )

  // ------------------------------------------------------------ trending / deals (home screen)
  .get("/featured", async ({ set }) => {
    set.headers["cache-control"] = "public, max-age=60";

    const recentItems = await db
      .select({
        id: inventoryItem.id,
        title: inventoryItem.title,
        rawPartNumber: inventoryItem.rawPartNumber,
        brandName: sql<string | null>`coalesce(${brand.name}, ${inventoryItem.brandText})`,
        categoryId: inventoryItem.categoryId,
        condition: inventoryItem.condition,
        available: sql<number>`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity}`,
        unit: inventoryItem.unit,
        unitPricePaise: inventoryItem.unitPricePaise,
        gstRatePercent: inventoryItem.gstRatePercent,
        sellerName: organization.name,
        sellerCity: businessProfile.city,
        sellerType: businessProfile.businessType,
      })
      .from(inventoryItem)
      .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
      .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
      .leftJoin(brand, eq(brand.id, inventoryItem.brandId))
      .where(
        and(
          eq(inventoryItem.status, "active"),
          sql`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity} >= 1`,
        ),
      )
      .orderBy(desc(inventoryItem.createdAt))
      .limit(20);

    return { recentItems };
  });
