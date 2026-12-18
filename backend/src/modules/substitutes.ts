/**
 * Substitute Finder (V4): rule-based bearing alternatives for a request.
 *
 * Matching is deterministic (backend/src/lib/bearings.ts): boundary dimensions
 * must match exactly and seal families must be compatible. Catalogue cross
 * references and aliases enrich the results; stock availability comes from the
 * normal Smart Match stock search. AI is only asked to explain a result that
 * the rules have already verified — it never picks or invents a substitute.
 */
import { Elysia, t } from "elysia";
import { eq, inArray, or, sql } from "drizzle-orm";
import { db } from "../db";
import { brand, part, partAlias, partRequest } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { findStock } from "../lib/matching";
import { normalizePartNumber } from "../lib/parts";
import {
  candidateFromCatalog,
  compareBearing,
  parseBearing,
  sealVariantPartNumber,
  tableAlternatives,
  type BearingComparison,
  type BearingSeal,
  type CandidateBearing,
  type ParsedBearing,
} from "../lib/bearings";
import { explainBearingSubstitute } from "../lib/ai";
import { log } from "../lib/logger";
import { notFound, unprocessable } from "../lib/errors";
import { Id, ShortText } from "./_shared";

type Req = typeof partRequest.$inferSelect;

export type SubstituteStock = {
  itemId: string;
  sellerId: string;
  sellerName: string;
  title: string;
  condition: string;
  available: number;
  unitPricePaise: number | null;
  distanceKm: number;
  lastConfirmedAt: Date;
};

export type SubstituteAlternative = {
  partNumber: string;
  brand: string | null;
  designation: string;
  boreMm: number;
  odMm: number;
  widthMm: number;
  seal: BearingSeal;
  sealRaw: string | null;
  matchType: CandidateBearing["matchType"];
  verified: boolean;
  comparison: BearingComparison;
  why: string[];
  warning: string | null;
  stockCount: number;
  stock: SubstituteStock[];
};

export type SubstitutesResult = {
  found: boolean;
  requested: {
    partNumber: string | null;
    title: string;
    brand: string | null;
    designation: string;
    series: string;
    boreMm: number;
    odMm: number;
    widthMm: number;
    seal: BearingSeal;
    sealRaw: string | null;
    exactInStockNearby: boolean;
  } | null;
  alternatives: SubstituteAlternative[];
  disclaimer: string;
};

const DISCLAIMER =
  "Dimensions are checked against a hand-checked bearing table. A technician must verify the part and approve any substitute before ordering.";

const MATCH_PRIORITY: Record<CandidateBearing["matchType"], number> = {
  catalog_cross_reference: 0,
  catalog_dimension: 1,
  catalog_alias: 2,
  dimension_match: 3,
  seal_variant: 4,
};

function requestedFromReq(req: Req): ParsedBearing | null {
  return parseBearing(req.rawPartNumber) ?? parseBearing(req.title) ?? parseBearing(req.description);
}

async function stockFor(req: Req, partNumber: string): Promise<SubstituteStock[]> {
  const rows = await findStock({
    text: partNumber,
    partNumber,
    lat: req.lat,
    lng: req.lng,
    radiusKm: req.searchRadiusKm,
    conditions: req.acceptableConditions,
    excludeOrgId: req.organizationId,
    limit: 3,
  });
  return rows
    .filter((s) => s.textScore >= 0.3)
    .map((s) => ({
      itemId: s.itemId,
      sellerId: s.sellerId,
      sellerName: s.sellerName,
      title: s.title,
      condition: s.condition,
      available: s.available,
      unitPricePaise: s.unitPricePaise,
      distanceKm: s.distanceKm,
      lastConfirmedAt: s.lastConfirmedAt,
    }));
}

/** Compute rule-based substitutes + nearby stock for a request (used by API and explain). */
export async function findSubstitutes(req: Req): Promise<SubstitutesResult> {
  const parsed = requestedFromReq(req);
  if (!parsed) {
    return {
      found: false,
      requested: null,
      alternatives: [],
      disclaimer: DISCLAIMER,
    };
  }

  const reqNorm = normalizePartNumber(req.rawPartNumber);
  const candidates = new Map<string, CandidateBearing>();

  const add = (candidate: CandidateBearing | null) => {
    if (!candidate) return;
    const key = normalizePartNumber(candidate.partNumber);
    if (!key) return;
    // The exact requested part number is not a substitute.
    if (reqNorm && key === reqNorm) return;
    const existing = candidates.get(key);
    if (!existing || MATCH_PRIORITY[candidate.matchType] < MATCH_PRIORITY[existing.matchType]) {
      candidates.set(key, candidate);
    }
  };

  // 1. Catalogue cross-references via exact part number or alias (e.g. 6205-2RSR → SKF 6205-2RSH).
  const matchedPartIds = new Set<string>();
  if (reqNorm) {
    const aliasMatches = await db.select({ partId: partAlias.partId }).from(partAlias).where(eq(partAlias.normalizedAlias, reqNorm));
    for (const a of aliasMatches) matchedPartIds.add(a.partId);
    const canonical = await db.select({ id: part.id }).from(part).where(eq(part.normalizedPartNumber, reqNorm));
    for (const c of canonical) matchedPartIds.add(c.id);
  }
  const matchedParts = matchedPartIds.size
    ? await db
        .select({ p: part, brandName: brand.name })
        .from(part)
        .leftJoin(brand, eq(brand.id, part.brandId))
        .where(inArray(part.id, [...matchedPartIds]))
    : [];
  const aliases = matchedPartIds.size
    ? await db.select().from(partAlias).where(inArray(partAlias.partId, [...matchedPartIds]))
    : [];

  for (const row of matchedParts) {
    add(
      candidateFromCatalog({
        partNumber: row.p.partNumber,
        brand: row.brandName,
        specs: row.p.specs,
        matchType: "catalog_cross_reference",
        note: row.p.name,
      }),
    );
  }
  for (const a of aliases) {
    if (reqNorm && a.normalizedAlias === reqNorm) continue;
    const owner = matchedParts.find((r) => r.p.id === a.partId);
    add(
      candidateFromCatalog({
        partNumber: a.alias,
        brand: null,
        specs: owner?.p.specs,
        matchType: "catalog_alias",
        note: owner ? `Listed as a cross-reference for ${owner.p.partNumber}` : null,
      }),
    );
  }

  // 2. Catalogue parts with identical boundary dimensions from their specs.
  const dimMatches = await db
    .select({ p: part, brandName: brand.name })
    .from(part)
    .leftJoin(brand, eq(brand.id, part.brandId))
    .where(
      sql`${part.specs}->>'boreMm' = ${String(parsed.boreMm)} and ${part.specs}->>'odMm' = ${String(parsed.odMm)} and ${part.specs}->>'widthMm' = ${String(parsed.widthMm)}`,
    );
  for (const row of dimMatches) {
    add(
      candidateFromCatalog({
        partNumber: row.p.partNumber,
        brand: row.brandName,
        specs: row.p.specs,
        matchType: "catalog_dimension",
        note: row.p.name,
      }),
    );
  }

  // 3. Hand-checked table: same designation with compatible seals, and same-dimension designations.
  for (const c of tableAlternatives(parsed)) add(c);

  const evals = [...candidates.values()]
    .map((c) => compareBearing(parsed, c))
    .filter((m) => m.verified)
    .sort((a, b) => {
      const exactSeal = Number(b.comparison.seal.matches) - Number(a.comparison.seal.matches);
      if (exactSeal !== 0) return exactSeal;
      const p = MATCH_PRIORITY[a.candidate.matchType] - MATCH_PRIORITY[b.candidate.matchType];
      if (p !== 0) return p;
      return a.candidate.partNumber.localeCompare(b.candidate.partNumber);
    })
    .slice(0, 8);

  const exactRequested = req.rawPartNumber ?? sealVariantPartNumber(parsed.designation, parsed.seal);
  const exactStock = await stockFor(req, exactRequested);
  const alternatives: SubstituteAlternative[] = [];
  for (const m of evals) {
    const stock = await stockFor(req, m.candidate.partNumber);
    alternatives.push({
      partNumber: m.candidate.partNumber,
      brand: m.candidate.brand,
      designation: m.candidate.designation,
      boreMm: m.candidate.boreMm,
      odMm: m.candidate.odMm,
      widthMm: m.candidate.widthMm,
      seal: m.candidate.seal,
      sealRaw: m.candidate.sealRaw,
      matchType: m.candidate.matchType,
      verified: m.verified,
      comparison: m.comparison,
      why: m.why,
      warning: m.warning,
      stockCount: stock.length,
      stock,
    });
  }
  // Prefer alternatives that are available nearby while keeping rule order.
  alternatives.sort((a, b) => Number(b.stockCount > 0) - Number(a.stockCount > 0));

  return {
    found: true,
    requested: {
      partNumber: req.rawPartNumber ?? null,
      title: req.title,
      brand: req.brandText,
      designation: parsed.designation,
      series: parsed.series,
      boreMm: parsed.boreMm,
      odMm: parsed.odMm,
      widthMm: parsed.widthMm,
      seal: parsed.seal,
      sealRaw: parsed.sealRaw,
      exactInStockNearby: exactStock.length > 0,
    },
    alternatives,
    disclaimer: DISCLAIMER,
  };
}

async function loadOwn(id: string, orgId: string) {
  const [r] = await db.select().from(partRequest).where(sql`${partRequest.id} = ${id} and ${partRequest.organizationId} = ${orgId}`);
  if (!r) throw notFound("Request");
  return r;
}

export const substitutesModule = new Elysia({ prefix: "/v1", tags: ["Substitutes"] })
  .use(http)
  .use(context)
  .get(
    "/requests/:id/substitutes",
    async ({ params, biz }) => {
      const req = await loadOwn(params.id, biz.id);
      return findSubstitutes(req);
    },
    {
      business: { can: { request: ["read"] } },
      rateLimit: { max: 60, windowSec: 60, scope: "request.substitutes" },
      params: t.Object({ id: Id }),
      detail: { summary: "Rule-based bearing substitutes for a request, with dimension/seal comparison and nearby stock" },
    },
  )
  .post(
    "/substitutes/explain",
    async ({ body, biz }) => {
      const req = await loadOwn(body.requestId, biz.id);
      const result = await findSubstitutes(req);
      const wanted = normalizePartNumber(body.partNumber);
      const alt = result.alternatives.find((a) => normalizePartNumber(a.partNumber) === wanted);
      if (!alt || !result.requested) throw unprocessable("That part is not a verified substitute for this request", { field: "partNumber" });
      const explanation = await explainBearingSubstitute({
        requested: {
          partNumber: result.requested.partNumber ?? result.requested.designation,
          designation: result.requested.designation,
          boreMm: result.requested.boreMm,
          odMm: result.requested.odMm,
          widthMm: result.requested.widthMm,
          sealLabel: alt.comparison.seal.requestedLabel,
        },
        alternative: {
          partNumber: alt.partNumber,
          brand: alt.brand,
          designation: alt.designation,
          boreMm: alt.boreMm,
          odMm: alt.odMm,
          widthMm: alt.widthMm,
          sealLabel: alt.comparison.seal.candidateLabel,
        },
        why: alt.why,
        warning: alt.warning,
      });
      log.info("substitutes.explain", { orgId: biz.id, requestId: req.id, partNumber: alt.partNumber });
      return { explanation, partNumber: alt.partNumber, provider: "gemini" as const };
    },
    {
      business: { can: { request: ["read"] }, allowMissingProfile: true },
      rateLimit: { max: 30, windowSec: 3600, scope: "substitutes.explain" },
      body: t.Object({ requestId: Id, partNumber: ShortText(80) }),
      detail: { summary: "AI plain-language explanation of an already rule-verified substitute" },
    },
  );
