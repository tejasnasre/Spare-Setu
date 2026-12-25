/**
 * Public browse endpoints — no auth required.
 *
 * Anyone can browse categories, search inventory, view product details and price a
 * guest cart. Login is only required to check out, request, or quote.
 *
 * Stock of businesses in private mode must not show up here in any form: not in results, item pages,
 * suggestions or counts ("Fanuc · 1 listed" is already a leak). `listed` takes care of that.
 */
import { Elysia, t } from "elysia";
import { and, asc, desc, eq, gte, inArray, ne, or, sql, type SQL } from "drizzle-orm";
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
  searchLog,
} from "../db/schema";
import { http } from "../plugins/http";
import { normalizePartNumber, toTsQuery } from "../lib/parts";
import { distanceKmSql } from "../lib/geo";
import { listedPublicly } from "../lib/privacy";
import { notFound, unprocessable } from "../lib/errors";
import { Id } from "./_shared";
import { publicBusiness } from "./business";
import { semanticEnabled, sniffImage } from "../lib/embeddings";
import { embedSearchImage, embedSearchQuery, fuseRanks, inOrder, nearestByImage, nearestByText, TUNING, type QueryVector } from "../lib/semantic";

const SORTS = ["relevance", "newest", "price_asc", "price_desc", "nearest"] as const;
type Sort = (typeof SORTS)[number];

const available = sql<number>`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity}`;
const thumbUrl = sql<string | null>`(
  select ${mediaAsset.url} from ${inventoryMedia}
  join ${mediaAsset} on ${mediaAsset.id} = ${inventoryMedia.mediaId}
  where ${inventoryMedia.inventoryItemId} = ${inventoryItem.id}
  order by ${inventoryMedia.sortOrder} limit 1
)`;

function listingFields(lat?: number, lng?: number) {
  return {
    id: inventoryItem.id,
    title: inventoryItem.title,
    rawPartNumber: inventoryItem.rawPartNumber,
    brandName: sql<string | null>`coalesce(${brand.name}, ${inventoryItem.brandText})`,
    categoryId: inventoryItem.categoryId,
    condition: inventoryItem.condition,
    available,
    unit: inventoryItem.unit,
    unitPricePaise: inventoryItem.unitPricePaise,
    gstRatePercent: inventoryItem.gstRatePercent,
    minOrderQuantity: inventoryItem.minOrderQuantity,
    thumbUrl,
    sellerId: inventoryItem.organizationId,
    sellerName: organization.name,
    sellerCity: businessProfile.city,
    sellerType: businessProfile.businessType,
    sellerVerified: sql<boolean>`${businessProfile.verificationStatus} = 'verified'`,
    sellerRating: businessProfile.ratingAvg,
    distanceKm: lat !== undefined && lng !== undefined
      ? sql<number>`round(${distanceKmSql(businessProfile.lat, businessProfile.lng, lat, lng)}::numeric, 1)::float`
      : sql<number | null>`null::float`,
    createdAt: inventoryItem.createdAt,
  };
}

const listingBase = () =>
  db
    .select({ ...listingFields() })
    .from(inventoryItem)
    .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
    .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
    .leftJoin(brand, eq(brand.id, inventoryItem.brandId));

const listed = and(eq(inventoryItem.status, "active"), listedPublicly)!;
const liveListing = and(listed, sql`${available} >= 1`)!;

/** A parent category matches its own items and its children's. */
const inCategory = (id: string) =>
  sql`${inventoryItem.categoryId} in (select ${partCategory.id} from ${partCategory} where ${partCategory.id} = ${id} or ${partCategory.parentId} = ${id})`;

function textSearch(q: string) {
  const n = normalizePartNumber(q);
  const tsq = toTsQuery(q);
  const like = "%" + q.replace(/[%_\\]/g, "") + "%";
  const score = sql<number>`greatest(
    ${n ? sql`case when ${inventoryItem.normalizedPartNumber} = ${n} then 1.0 else 0 end` : sql`0`},
    ${n ? sql`coalesce(similarity(${inventoryItem.normalizedPartNumber}, ${n}), 0)` : sql`0`},
    ${tsq ? sql`least(ts_rank(${inventoryItem.searchVector}, to_tsquery('simple', ${tsq})) * 5, 0.9)` : sql`0`},
    coalesce(similarity(${inventoryItem.title}, ${q}), 0) * 0.8
  )`;
  const match = sql`(
    ${n ? sql`${inventoryItem.normalizedPartNumber} = ${n} or ${inventoryItem.normalizedPartNumber} % ${n} or ${inventoryItem.normalizedPartNumber} like ${n + "%"} or` : sql``}
    ${tsq ? sql`${inventoryItem.searchVector} @@ to_tsquery('simple', ${tsq}) or` : sql``}
    ${inventoryItem.title} % ${q} or
    ${inventoryItem.title} ilike ${like} or
    coalesce(${brand.name}, ${inventoryItem.brandText}, '') ilike ${like}
  )`;
  return { score, match };
}

const ListQuery = {
  categoryId: t.Optional(Id),
  brandId: t.Optional(Id),
  sellerId: t.Optional(Id),
  condition: t.Optional(t.Union([t.Literal("new"), t.Literal("new_old_stock"), t.Literal("refurbished"), t.Literal("used_working"), t.Literal("for_parts")])),
  sellerType: t.Optional(t.Union([t.Literal("manufacturer"), t.Literal("dealer"), t.Literal("distributor"), t.Literal("repair_shop")])),
  verifiedOnly: t.Optional(t.BooleanString()),
  pricedOnly: t.Optional(t.BooleanString()),
  priceMinPaise: t.Optional(t.Numeric({ minimum: 0 })),
  priceMaxPaise: t.Optional(t.Numeric({ minimum: 0 })),
  lat: t.Optional(t.Numeric({ minimum: 6, maximum: 38 })),
  lng: t.Optional(t.Numeric({ minimum: 68, maximum: 98 })),
  sort: t.Optional(t.Union(SORTS.map((s) => t.Literal(s)))),
  /** Offset-based: lists can be sorted by price or distance, so an id cursor doesn't work. */
  cursor: t.Optional(t.String({ pattern: "^[0-9]{1,6}$" })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, default: 20 })),
};

type ListParams = {
  q?: string;
  categoryId?: string;
  brandId?: string;
  sellerId?: string;
  condition?: string;
  sellerType?: string;
  verifiedOnly?: boolean;
  pricedOnly?: boolean;
  priceMinPaise?: number;
  priceMaxPaise?: number;
  lat?: number;
  lng?: number;
  sort?: Sort;
  cursor?: string;
  limit?: number;
};

/** Live listings matching the browse filters (everything except the text query). */
function filterWhere(p: ListParams): SQL {
  return and(
    liveListing,
    p.categoryId ? inCategory(p.categoryId) : undefined,
    p.brandId ? eq(inventoryItem.brandId, p.brandId) : undefined,
    p.sellerId ? eq(inventoryItem.organizationId, p.sellerId) : undefined,
    p.condition ? sql`${inventoryItem.condition} = ${p.condition}` : undefined,
    p.sellerType ? sql`${businessProfile.businessType} = ${p.sellerType}` : undefined,
    p.verifiedOnly ? eq(businessProfile.verificationStatus, "verified") : undefined,
    p.pricedOnly ? sql`${inventoryItem.unitPricePaise} is not null` : undefined,
    p.priceMinPaise !== undefined ? gte(inventoryItem.unitPricePaise, p.priceMinPaise) : undefined,
    p.priceMaxPaise !== undefined ? sql`${inventoryItem.unitPricePaise} <= ${p.priceMaxPaise}` : undefined,
  )!;
}

function sortOrder(sort: Sort, p: ListParams, relevance: SQL[]): SQL[] {
  const hasGeo = p.lat !== undefined && p.lng !== undefined;
  const orderBy: SQL[] = {
    relevance,
    newest: [],
    price_asc: [sql`${inventoryItem.unitPricePaise} asc nulls last`],
    price_desc: [sql`${inventoryItem.unitPricePaise} desc nulls last`],
    nearest: hasGeo ? [sql`${distanceKmSql(businessProfile.lat, businessProfile.lng, p.lat!, p.lng!)} asc`] : [],
  }[sort];
  return [...orderBy, sql`${inventoryItem.createdAt} desc`, sql`${inventoryItem.id} desc`];
}

/** Listing cards for `ids`, in the order given. */
const listingsById = (ids: string[], p: Pick<ListParams, "lat" | "lng">) =>
  inOrder(ids, (page) =>
    db
      .select(listingFields(p.lat, p.lng))
      .from(inventoryItem)
      .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
      .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
      .leftJoin(brand, eq(brand.id, inventoryItem.brandId))
      .where(inArray(inventoryItem.id, page)),
  );

async function listListings(p: ListParams) {
  const limit = p.limit ?? 20;
  const offset = Number(p.cursor ?? 0);
  const hasGeo = p.lat !== undefined && p.lng !== undefined;
  const text = p.q ? textSearch(p.q) : null;
  const sort: Sort = p.sort === "nearest" && !hasGeo ? "newest" : (p.sort ?? (text ? "relevance" : "newest"));

  // Semantic search when a provider is configured and reachable; otherwise keyword-only, as before.
  const qv = p.q && text && semanticEnabled() ? await embedSearchQuery(p.q) : null;
  if (p.q && text && qv) return hybridListings(p, text, qv, sort, limit, offset);

  const rows = await db
    .select({ ...listingFields(p.lat, p.lng), total: sql<number>`(count(*) over())::int` })
    .from(inventoryItem)
    .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
    .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
    .leftJoin(brand, eq(brand.id, inventoryItem.brandId))
    .where(and(filterWhere(p), text?.match))
    .orderBy(...sortOrder(sort, p, text ? [sql`${text.score} desc`] : []))
    .limit(limit)
    .offset(offset);

  const total = rows[0]?.total ?? 0;
  const items = rows.map(({ total: _, ...r }) => r);
  return { items, total, sort, nextCursor: offset + items.length < total ? String(offset + items.length) : null, semantic: null };
}

/**
 * Keyword + semantic search (docs/search.md). Three ranked candidate lists, fused by rank:
 *  1. keyword (part number, full text, trigram), as before
 *  2. query vector vs listing text vectors (Gemini)
 *  3. query vector vs listing photo vectors (Gemini only: same space as text)
 * Exact part-number matches are pinned first so semantic results never bury them.
 */
async function hybridListings(p: ListParams, text: ReturnType<typeof textSearch>, qv: QueryVector, sort: Sort, limit: number, offset: number) {
  const where = filterWhere(p);
  const [keyword, byText, byImage] = await Promise.all([
    db
      .select({ id: inventoryItem.id, score: text.score })
      .from(inventoryItem)
      .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
      .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
      .leftJoin(brand, eq(brand.id, inventoryItem.brandId))
      .where(and(where, text.match))
      .orderBy(sql`${text.score} desc`, sql`${inventoryItem.createdAt} desc`)
      .limit(TUNING.candidates),
    nearestByText(qv, where, TUNING.maxDistance.geminiText),
    nearestByImage(qv.vector, where, TUNING.maxDistance.geminiTextToImage),
  ]);

  const fused = fuseRanks(
    [{ ids: keyword.map((r) => r.id) }, { ids: byText }, { ids: byImage, weight: 0.7 }],
    { pinned: keyword.filter((r) => r.score >= 1).map((r) => r.id) },
  );
  const total = fused.length;

  let items: Awaited<ReturnType<typeof listingsById>>;
  if (sort === "relevance") {
    items = await listingsById(fused.slice(offset, offset + limit), p);
  } else {
    // Other sorts reorder the matched set; it is capped by TUNING.candidates per list.
    const ordered = total
      ? await db
          .select({ id: inventoryItem.id })
          .from(inventoryItem)
          .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
          .where(inArray(inventoryItem.id, fused))
          .orderBy(...sortOrder(sort, p, []))
          .limit(limit)
          .offset(offset)
      : [];
    items = await listingsById(ordered.map((r) => r.id), p);
  }
  return { items, total, sort, nextCursor: offset + items.length < total ? String(offset + items.length) : null, semantic: qv.provider };
}

export const browseModule = new Elysia({ prefix: "/v1/browse", tags: ["Browse"] })
  .use(http)

  // ------------------------------------------------------------ categories (tree, with live item counts)
  .get("/categories", async ({ set }) => {
    set.headers["cache-control"] = "public, max-age=300";
    const [rows, counts] = await Promise.all([
      db.select().from(partCategory).orderBy(asc(partCategory.sortOrder), asc(partCategory.name)),
      db
        .select({ categoryId: inventoryItem.categoryId, n: sql<number>`count(*)::int` })
        .from(inventoryItem)
        .where(liveListing)
        .groupBy(inventoryItem.categoryId),
    ]);
    const direct = new Map(counts.map((c) => [c.categoryId, c.n]));
    const byParent = new Map<string | null, typeof rows>();
    for (const r of rows) byParent.set(r.parentId, [...(byParent.get(r.parentId) ?? []), r]);
    type Node = (typeof rows)[number] & { itemCount: number; children: Node[] };
    const build = (pid: string | null): Node[] =>
      (byParent.get(pid) ?? []).map((c) => {
        const children = build(c.id);
        return { ...c, children, itemCount: (direct.get(c.id) ?? 0) + children.reduce((s, ch) => s + ch.itemCount, 0) };
      });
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
        .where(query.q ? sql`${brand.name} ilike ${query.q.replace(/[%_\\]/g, "") + "%"} or ${brand.name} % ${query.q}` : undefined)
        .orderBy(desc(brand.isVerified), asc(brand.name))
        .limit(50);
    },
    { query: t.Object({ q: t.Optional(t.String({ maxLength: 60 })) }) },
  )

  // ------------------------------------------------------------ autocomplete
  .get(
    "/suggest",
    async ({ query, set }) => {
      set.headers["cache-control"] = "public, max-age=30";
      const q = query.q.trim();
      const prefix = q.replace(/[%_\\]/g, "") + "%";
      const like = "%" + q.replace(/[%_\\]/g, "") + "%";
      const n = normalizePartNumber(q);
      const [parts, cats, brands] = await Promise.all([
        db
          .selectDistinctOn([inventoryItem.title], {
            title: inventoryItem.title,
            partNumber: inventoryItem.rawPartNumber,
            score: sql<number>`similarity(${inventoryItem.title}, ${q})`,
          })
          .from(inventoryItem)
          .where(and(liveListing, or(sql`${inventoryItem.title} ilike ${like}`, n ? sql`${inventoryItem.normalizedPartNumber} like ${n + "%"}` : undefined)))
          .orderBy(inventoryItem.title)
          .limit(20),
        db
          .select({ id: partCategory.id, name: partCategory.name })
          .from(partCategory)
          .where(sql`${partCategory.name} ilike ${like}`)
          .limit(3),
        db
          .select({ id: brand.id, name: brand.name })
          .from(brand)
          .where(sql`${brand.name} ilike ${prefix}`)
          .limit(3),
      ]);
      return [
        ...cats.map((c) => ({ type: "category" as const, id: c.id, label: c.name })),
        ...brands.map((b) => ({ type: "brand" as const, id: b.id, label: b.name })),
        ...parts
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
          .map((p) => ({ type: "query" as const, id: null, label: p.title, partNumber: p.partNumber })),
      ];
    },
    { query: t.Object({ q: t.String({ minLength: 2, maxLength: 120 }) }) },
  )

  // ------------------------------------------------------------ trending searches
  .get("/trending", async ({ set }) => {
    set.headers["cache-control"] = "public, max-age=300";
    const rows = await db
      .select({ query: searchLog.query, n: sql<number>`count(*)::int` })
      .from(searchLog)
      .where(and(sql`${searchLog.createdAt} > now() - interval '14 days'`, sql`${searchLog.resultCount} > 0`))
      .groupBy(searchLog.query)
      .orderBy(sql`count(*) desc`)
      .limit(10);
    return rows.map((r) => r.query);
  })

  // ------------------------------------------------------------ search (public)
  .get(
    "/search",
    async ({ query }) => {
      const result = await listListings(query);
      if (!query.cursor) {
        void db
          .insert(searchLog)
          .values({ query: query.q.trim().toLowerCase().slice(0, 60), resultCount: result.total })
          .catch(() => {});
      }
      return result;
    },
    { query: t.Object({ q: t.String({ minLength: 2, maxLength: 120 }), ...ListQuery }) },
  )

  // ------------------------------------------------------------ search by photo (public)
  /**
   * A photo of the part (e.g. a broken one) → visually similar listings, matched against listing
   * photos and listing text in Gemini's shared space. Gemini only: 503 PHOTO_SEARCH_UNAVAILABLE when
   * it is down, so the app can point the user to text search. The app sends a resized JPEG.
   */
  .post(
    "/search/image",
    async ({ body, query }) => {
      const bytes = new Uint8Array(await body.image.arrayBuffer());
      const mimeType = sniffImage(bytes);
      if (!mimeType) throw unprocessable("Upload the photo as JPEG or PNG");
      const vector = await embedSearchImage({ mimeType, data: bytes });

      const where = filterWhere(query);
      const [byImage, byText] = await Promise.all([
        nearestByImage(vector, where, TUNING.maxDistance.imageToImage, { limit: 60, margin: TUNING.imageMargin }),
        nearestByText({ provider: "gemini", vector }, where, TUNING.maxDistance.imageToText, 60),
      ]);
      const ids = fuseRanks([{ ids: byImage }, { ids: byText, weight: 0.7 }]).slice(0, query.limit ?? 30);
      const items = await listingsById(ids, query);
      return { items, total: items.length, sort: "relevance" as const, nextCursor: null, semantic: "gemini" as const };
    },
    {
      rateLimit: { max: 20, windowSec: 600, scope: "browse.search_image" },
      body: t.Object({ image: t.File({ maxSize: "3m" }) }),
      query: t.Object({
        categoryId: t.Optional(Id),
        lat: t.Optional(t.Numeric({ minimum: 6, maximum: 38 })),
        lng: t.Optional(t.Numeric({ minimum: 68, maximum: 98 })),
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, default: 30 })),
      }),
    },
  )

  // ------------------------------------------------------------ list items by category / brand / seller (public)
  .get("/items", ({ query }) => listListings(query), { query: t.Object(ListQuery) })

  // ------------------------------------------------------------ item detail (public)
  .get(
    "/items/:id",
    async ({ params, query }) => {
      const [item] = await db
        .select()
        .from(inventoryItem)
        .where(and(eq(inventoryItem.id, params.id), listed));
      if (!item) throw notFound("Item");

      const samepart = item.partId
        ? eq(inventoryItem.partId, item.partId)
        : item.normalizedPartNumber
          ? eq(inventoryItem.normalizedPartNumber, item.normalizedPartNumber)
          : undefined;

      const fields = listingFields(query.lat, query.lng);
      const listing = () =>
        db
          .select(fields)
          .from(inventoryItem)
          .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
          .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
          .leftJoin(brand, eq(brand.id, inventoryItem.brandId));

      const [[seller], media, brandRow, category, otherSellers, similar] = await Promise.all([
        db
          .select({ p: businessProfile, org: { name: organization.name, logo: organization.logo, slug: organization.slug } })
          .from(businessProfile)
          .innerJoin(organization, eq(organization.id, businessProfile.organizationId))
          .where(eq(businessProfile.organizationId, item.organizationId)),
        db
          .select({ id: mediaAsset.id, url: mediaAsset.url, width: mediaAsset.width, height: mediaAsset.height })
          .from(inventoryMedia)
          .innerJoin(mediaAsset, eq(mediaAsset.id, inventoryMedia.mediaId))
          .where(eq(inventoryMedia.inventoryItemId, item.id))
          .orderBy(inventoryMedia.sortOrder),
        item.brandId ? db.select({ name: brand.name }).from(brand).where(eq(brand.id, item.brandId)) : Promise.resolve([]),
        item.categoryId
          ? db.select({ id: partCategory.id, name: partCategory.name, parentId: partCategory.parentId }).from(partCategory).where(eq(partCategory.id, item.categoryId))
          : Promise.resolve([]),
        // Same part from other sellers — the marketplace's price/distance comparison.
        samepart
          ? listing()
              .where(and(liveListing, samepart, ne(inventoryItem.organizationId, item.organizationId)))
              .orderBy(sql`${inventoryItem.unitPricePaise} asc nulls last`)
              .limit(10)
          : Promise.resolve([]),
        item.categoryId
          ? listing()
              .where(and(liveListing, eq(inventoryItem.categoryId, item.categoryId), ne(inventoryItem.id, item.id), samepart ? sql`not (${samepart})` : undefined))
              .orderBy(desc(inventoryItem.createdAt))
              .limit(10)
          : Promise.resolve([]),
      ]);

      let catalogPart: Record<string, unknown> | null = null;
      if (item.partId) {
        const [p] = await db.select().from(part).where(eq(part.id, item.partId));
        if (p) {
          const aliases = await db.select({ alias: partAlias.alias, kind: partAlias.kind }).from(partAlias).where(eq(partAlias.partId, p.id));
          const { searchVector: _, createdByUserId: __, ...rest } = p;
          catalogPart = { ...rest, aliases };
        }
      }

      const { searchVector: _, ...rest } = item;
      return {
        item: {
          ...rest,
          brandName: brandRow[0]?.name ?? item.brandText,
          categoryName: category[0]?.name ?? null,
          category: category[0] ?? null,
          available: item.quantity - item.reservedQuantity,
          media,
        },
        catalogPart,
        seller: seller ? publicBusiness(seller.p, seller.org) : null,
        otherSellers,
        similar,
      };
    },
    {
      params: t.Object({ id: Id }),
      query: t.Object({ lat: t.Optional(t.Numeric({ minimum: 6, maximum: 38 })), lng: t.Optional(t.Numeric({ minimum: 68, maximum: 98 })) }),
    },
  )

  // ------------------------------------------------------------ guest cart pricing
  /** Re-prices a device-local cart: current price, stock and per-seller totals. No auth. */
  .post(
    "/cart/price",
    async ({ body }) => {
      const ids = [...new Set(body.lines.map((l) => l.inventoryItemId))];
      const rows = await listingBase()
        .where(and(inArray(inventoryItem.id, ids), listed));
      const byId = new Map(rows.map((r) => [r.id, r]));

      type Line = { inventoryItemId: string; quantity: number; listing: (typeof rows)[number] | null; issue: string | null; subtotalPaise: number; gstPaise: number };
      const lines: Line[] = body.lines.map((l) => {
        const it = byId.get(l.inventoryItemId) ?? null;
        let issue: string | null = null;
        if (!it) issue = "unavailable";
        else if (it.unitPricePaise === null) issue = "price_on_request";
        else if (it.available < l.quantity) issue = it.available < 1 ? "out_of_stock" : "insufficient_stock";
        else if (l.quantity < it.minOrderQuantity) issue = "below_min_order";
        const subtotalPaise = it?.unitPricePaise ? it.unitPricePaise * l.quantity : 0;
        const gstPaise = it ? Math.round((subtotalPaise * Number(it.gstRatePercent)) / 100) : 0;
        return { inventoryItemId: l.inventoryItemId, quantity: l.quantity, listing: it, issue, subtotalPaise, gstPaise };
      });

      const groups = new Map<string, { sellerId: string; sellerName: string; sellerCity: string; lines: Line[]; subtotalPaise: number; gstPaise: number; totalPaise: number }>();
      const orphans: Line[] = [];
      for (const l of lines) {
        if (!l.listing) { orphans.push(l); continue; }
        const g = groups.get(l.listing.sellerId) ?? { sellerId: l.listing.sellerId, sellerName: l.listing.sellerName, sellerCity: l.listing.sellerCity, lines: [], subtotalPaise: 0, gstPaise: 0, totalPaise: 0 };
        g.lines.push(l);
        if (!l.issue) {
          g.subtotalPaise += l.subtotalPaise;
          g.gstPaise += l.gstPaise;
          g.totalPaise += l.subtotalPaise + l.gstPaise;
        }
        groups.set(l.listing.sellerId, g);
      }
      const sellers = [...groups.values()];
      return {
        sellers,
        unavailable: orphans,
        subtotalPaise: sellers.reduce((s, g) => s + g.subtotalPaise, 0),
        gstPaise: sellers.reduce((s, g) => s + g.gstPaise, 0),
        totalPaise: sellers.reduce((s, g) => s + g.totalPaise, 0),
        hasIssues: lines.some((l) => l.issue),
        /** GST shown is an estimate; the CGST/SGST vs IGST split is fixed at checkout from both GSTINs. */
        gstIsEstimate: true,
      };
    },
    {
      body: t.Object({
        lines: t.Array(t.Object({ inventoryItemId: Id, quantity: t.Integer({ minimum: 1, maximum: 100000 }) }), { minItems: 1, maxItems: 50 }),
      }),
    },
  )

  // ------------------------------------------------------------ home screen
  .get("/featured", async ({ set }) => {
    set.headers["cache-control"] = "public, max-age=60";
    const fields = listingFields();
    const base = () =>
      db
        .select(fields)
        .from(inventoryItem)
        .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
        .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
        .leftJoin(brand, eq(brand.id, inventoryItem.brandId));

    const [newArrivals, surplusDeals, topSellers, popularBrands] = await Promise.all([
      base().where(and(liveListing, eq(inventoryItem.condition, "new"))).orderBy(desc(inventoryItem.createdAt)).limit(12),
      base()
        .where(and(liveListing, inArray(inventoryItem.condition, ["new_old_stock", "refurbished", "used_working"])))
        .orderBy(desc(inventoryItem.createdAt))
        .limit(12),
      db
        .select({
          id: organization.id,
          name: organization.name,
          logo: organization.logo,
          businessType: businessProfile.businessType,
          city: businessProfile.city,
          ratingAvg: businessProfile.ratingAvg,
          ordersCompleted: businessProfile.ordersCompleted,
          listingCount: sql<number>`(select count(*)::int from ${inventoryItem} where ${inventoryItem.organizationId} = ${organization.id} and ${inventoryItem.status} = 'active')`,
        })
        .from(businessProfile)
        .innerJoin(organization, eq(organization.id, businessProfile.organizationId))
        .where(and(eq(businessProfile.verificationStatus, "verified"), eq(businessProfile.privateMode, false)))
        .orderBy(desc(businessProfile.ordersCompleted))
        .limit(8),
      db
        .select({ id: brand.id, name: brand.name, listingCount: sql<number>`count(*)::int` })
        .from(inventoryItem)
        .innerJoin(brand, eq(brand.id, inventoryItem.brandId))
        .where(liveListing)
        .groupBy(brand.id, brand.name)
        .orderBy(sql`count(*) desc`)
        .limit(10),
    ]);

    return { newArrivals, surplusDeals, topSellers, popularBrands };
  });
