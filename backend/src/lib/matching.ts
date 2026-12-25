/**
 * Matching engine (MVP: transparent, rule-based scoring in SQL — no ML yet).
 *
 * score = 0.50·text + 0.20·distance + 0.10·freshness + 0.10·trust + 0.10·speed
 *   text      exact part / normalised part number = 1.0, catalog cross-reference = 0.95,
 *             else max(trigram similarity of part numbers, full-text rank)
 *   distance  1 at 0 km → 0 at the search radius
 *   freshness 1 if stock confirmed in the last 7 days, decays to 0 at 90 days
 *   trust     rating (0–5 → 0–1), small bonus for completed orders
 *   speed     past reply speed: 1/(1 + medianResponseMinutes/30), neutral 0.5 until known
 */
import { and, eq, ne, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { brand, businessProfile, inventoryItem, organization } from "../db/schema";
import { CELL_ERROR_KM, cellDistanceKmSql, distanceKmSql, withinBox } from "./geo";
import { normalizePartNumber, toTsQuery } from "./parts";

/**
 * Which businesses a match may return. "public" is the default and safe to show a buyer. "private" returns
 * only businesses in private mode (lib/privacy.ts), and only to decide whom to alert: never send it to a buyer.
 */
export type Audience = "public" | "private";

/** Distance and reach for one audience. Private businesses are placed by grid cell, so probing with small radii finds nothing finer. */
function within(q: { lat: number; lng: number; radiusKm: number }, audience: Audience) {
  const hidden = audience === "private";
  const { lat, lng, privateMode } = businessProfile;
  const dist = hidden ? cellDistanceKmSql(lat, lng, q.lat, q.lng) : distanceKmSql(lat, lng, q.lat, q.lng);
  const reachKm = q.radiusKm + (hidden ? CELL_ERROR_KM : 0);
  return {
    dist,
    inReach: and(
      eq(privateMode, hidden),
      withinBox(lat, lng, q.lat, q.lng, reachKm + (hidden ? CELL_ERROR_KM : 0)),
      sql`${dist} <= ${reachKm}`,
    ),
  };
}

export type MatchQuery = {
  text: string;
  partNumber?: string | null;
  partId?: string | null;
  lat: number;
  lng: number;
  radiusKm: number;
  conditions?: string[];
  minQuantity?: number;
  excludeOrgId?: string;
  limit?: number;
  audience?: Audience;
};

export async function findStock(q: MatchQuery) {
  const n = normalizePartNumber(q.partNumber) ?? normalizePartNumber(q.text);
  const tsq = toTsQuery([q.text, q.partNumber].filter(Boolean).join(" "));
  const { dist, inReach } = within(q, q.audience ?? "public");

  // Parts equivalent to the requested one via the catalog (cross references, superseded numbers).
  // Every number for the same catalog part(s): canonical PN + all aliases (cross-brand equivalents,
  // shop-floor spellings). Superseded numbers count too — the newer part fits.
  const equivalentPn: SQL = n
    ? sql`${inventoryItem.normalizedPartNumber} in (
        with p as (select id from part where normalized_part_number = ${n}
                   union select part_id from part_alias where normalized_alias = ${n})
        select normalized_part_number from part where id in (select id from p)
        union select normalized_alias from part_alias where part_id in (select id from p))`
    : sql`false`;

  const text = sql<number>`greatest(
    ${q.partId ? sql`case when ${inventoryItem.partId} = ${q.partId} then 1.0 else 0 end` : sql`0`},
    ${n ? sql`case when ${inventoryItem.normalizedPartNumber} = ${n} then 1.0 else 0 end` : sql`0`},
    case when ${equivalentPn} then 0.95 else 0 end,
    ${n ? sql`coalesce(similarity(${inventoryItem.normalizedPartNumber}, ${n}), 0)` : sql`0`},
    ${tsq ? sql`least(ts_rank(${inventoryItem.searchVector}, to_tsquery('simple', ${tsq})) * 5, 0.9)` : sql`0`},
    coalesce(similarity(${inventoryItem.title}, ${q.text}), 0) * 0.8
  )`;
  const fresh = sql<number>`greatest(0, least(1, 1 - (extract(epoch from (now() - ${inventoryItem.lastConfirmedAt})) / 86400 - 7) / 83))`;
  const trust = sql<number>`(${businessProfile.ratingAvg}::float / 5) * 0.8 + least(${businessProfile.ordersCompleted}, 20)::float / 100`;
  const speed = sql<number>`case when ${businessProfile.medianResponseMinutes} is null then 0.5 else 1.0 / (1.0 + ${businessProfile.medianResponseMinutes}::float / 30.0) end`;
  const score = sql<number>`(0.50 * ${text} + 0.20 * greatest(0, 1 - ${dist} / ${q.radiusKm}) + 0.10 * ${fresh} + 0.10 * ${trust} + 0.10 * ${speed})`;

  const textMatch = sql`(
    ${q.partId ? sql`${inventoryItem.partId} = ${q.partId} or` : sql``}
    ${n ? sql`${inventoryItem.normalizedPartNumber} = ${n} or ${inventoryItem.normalizedPartNumber} % ${n} or ${equivalentPn} or` : sql``}
    ${tsq ? sql`${inventoryItem.searchVector} @@ to_tsquery('simple', ${tsq}) or` : sql``}
    ${inventoryItem.title} % ${q.text}
  )`;

  return db
    .select({
      itemId: inventoryItem.id,
      title: inventoryItem.title,
      partNumber: inventoryItem.rawPartNumber,
      brand: sql<string | null>`coalesce(${brand.name}, ${inventoryItem.brandText})`,
      condition: inventoryItem.condition,
      available: sql<number>`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity}`,
      unit: inventoryItem.unit,
      unitPricePaise: inventoryItem.unitPricePaise,
      gstRatePercent: inventoryItem.gstRatePercent,
      lastConfirmedAt: inventoryItem.lastConfirmedAt,
      sellerId: businessProfile.organizationId,
      sellerName: organization.name,
      sellerType: businessProfile.businessType,
      sellerRating: businessProfile.ratingAvg,
      sellerRatingCount: businessProfile.ratingCount,
      sellerCity: businessProfile.city,
      offersDelivery: businessProfile.offersDelivery,
      distanceKm: dist,
      textScore: text,
      score,
    })
    .from(inventoryItem)
    .innerJoin(businessProfile, eq(businessProfile.organizationId, inventoryItem.organizationId))
    .innerJoin(organization, eq(organization.id, inventoryItem.organizationId))
    .leftJoin(brand, eq(brand.id, inventoryItem.brandId))
    .where(
      and(
        eq(inventoryItem.status, "active"),
        sql`${inventoryItem.quantity} - ${inventoryItem.reservedQuantity} >= ${q.minQuantity ?? 1}`,
        eq(businessProfile.verificationStatus, "verified"),
        q.excludeOrgId ? ne(inventoryItem.organizationId, q.excludeOrgId) : undefined,
        q.conditions?.length ? sql`${inventoryItem.condition}::text = any(${`{${q.conditions.join(",")}}`}::text[])` : undefined,
        inReach,
        textMatch,
      ),
    )
    .orderBy(sql`${score} desc`)
    .limit(q.limit ?? 30);
}

/**
 * Suppliers who *might* have it even though it isn't listed: verified businesses
 * that deal in the category (or brand) and accept requests, within radius.
 * This is what makes the network useful while stock data is still sparse.
 */
export async function findLikelySuppliers(q: { lat: number; lng: number; radiusKm: number; categoryId?: string | null; brandId?: string | null; excludeOrgId: string; limit?: number; audience?: Audience }) {
  const { dist, inReach } = within(q, q.audience ?? "public");
  const dealsIn = sql`(
    ${q.categoryId ? sql`exists (select 1 from business_category bc join part_category pc on pc.id = bc.category_id
        where bc.organization_id = ${businessProfile.organizationId} and (pc.id = ${q.categoryId} or pc.id = (select parent_id from part_category where id = ${q.categoryId}))) or` : sql``}
    ${q.brandId ? sql`exists (select 1 from business_brand bb where bb.organization_id = ${businessProfile.organizationId} and bb.brand_id = ${q.brandId}) or` : sql``}
    false
  )`;
  return db
    .select({ organizationId: businessProfile.organizationId, distanceKm: dist, businessType: businessProfile.businessType })
    .from(businessProfile)
    .where(
      and(
        eq(businessProfile.verificationStatus, "verified"),
        eq(businessProfile.acceptsRequests, true),
        ne(businessProfile.organizationId, q.excludeOrgId),
        inReach,
        q.categoryId || q.brandId ? dealsIn : sql`${businessProfile.businessType} in ('dealer','distributor','repair_shop','oem_service_center')`,
      ),
    )
    .orderBy(dist)
    .limit(q.limit ?? 40);
}
