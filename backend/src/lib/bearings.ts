/**
 * Hand-checked bearing dimension table + rule-based substitute matching (V4).
 *
 * Source: ISO 15 boundary dimensions as listed in the SKF / FAG general
 * catalogues for common deep-groove ball bearings (6000, 6200 and 6300 series).
 * Only the most common sizes are listed — extend this table by hand from a
 * manufacturer catalogue rather than guessing dimensions.
 *
 * Rules (deterministic, no AI):
 *  - bore, outer diameter and width must match EXACTLY;
 *  - seal type must be compatible:
 *      2RS <-> 2RS exact; ZZ <-> ZZ exact;
 *      2RS <-> ZZ allowed with a dust/water warning;
 *      open -> sealed allowed (upgrade); sealed -> open NOT allowed.
 *
 * AI is only used to write a plain-language explanation of an already verified rule match.
 */

export type BearingSeal = "2RS" | "ZZ" | "open";

export type BearingDimensions = {
  designation: string;
  series: "6000" | "6200" | "6300";
  boreMm: number;
  odMm: number;
  widthMm: number;
};

export type ParsedBearing = BearingDimensions & {
  seal: BearingSeal;
  /** Seal code as written on the part (e.g. "2RSH", "DDU", "ZZ"), null for open. */
  sealRaw: string | null;
};

export const SEAL_LABELS: Record<BearingSeal, string> = {
  "2RS": "Rubber sealed (2RS)",
  ZZ: "Metal shielded (ZZ)",
  open: "Open",
};

const dims = (designation: string, boreMm: number, odMm: number, widthMm: number): BearingDimensions => ({
  designation,
  series: designation.slice(0, 2) + "00" as BearingDimensions["series"],
  boreMm,
  odMm,
  widthMm,
});

/** Common deep-groove ball bearings: designation → bore × OD × width (mm). */
export const BEARING_TABLE: Record<string, BearingDimensions> = Object.fromEntries(
  [
    // 6000 series (extra-light)
    dims("6000", 10, 26, 8),
    dims("6001", 12, 28, 8),
    dims("6002", 15, 32, 9),
    dims("6003", 17, 35, 10),
    dims("6004", 20, 42, 12),
    dims("6005", 25, 47, 12),
    dims("6006", 30, 55, 13),
    dims("6007", 35, 62, 14),
    dims("6008", 40, 68, 15),
    dims("6009", 45, 75, 16),
    dims("6010", 50, 80, 16),
    // 6200 series (light)
    dims("6200", 10, 30, 9),
    dims("6201", 12, 32, 10),
    dims("6202", 15, 35, 11),
    dims("6203", 17, 40, 12),
    dims("6204", 20, 47, 14),
    dims("6205", 25, 52, 15),
    dims("6206", 30, 62, 16),
    dims("6207", 35, 72, 17),
    dims("6208", 40, 80, 18),
    dims("6209", 45, 85, 19),
    dims("6210", 50, 90, 20),
    dims("6211", 55, 100, 21),
    dims("6212", 60, 110, 22),
    // 6300 series (medium)
    dims("6300", 10, 35, 11),
    dims("6301", 12, 37, 12),
    dims("6302", 15, 42, 13),
    dims("6303", 17, 47, 14),
    dims("6304", 20, 52, 15),
    dims("6305", 25, 62, 17),
    dims("6306", 30, 72, 19),
    dims("6307", 35, 80, 21),
    dims("6308", 40, 90, 23),
    dims("6309", 45, 100, 25),
    dims("6310", 50, 110, 27),
  ].map((d) => [d.designation, d]),
);

const SEAL_CODE_RE = /^(?:OPEN)$/;

/** Map a part-number suffix like 2RSH / DDU / LLU / ZZ / Z to a normalized seal family. */
export function classifySeal(raw: string | null | undefined): { seal: BearingSeal; sealRaw: string | null } {
  const written = (raw ?? "").trim().toUpperCase().replace(/^[-/\s]+/, "");
  const s = written.replace(/[^A-Z0-9]/g, "");
  if (!s) return { seal: "open", sealRaw: null };
  if (SEAL_CODE_RE.test(s)) return { seal: "open", sealRaw: written };
  if (/(?:2RS|RSH|RSR|RS1|DDU|LLU|LL|RS)/.test(s)) return { seal: "2RS", sealRaw: written };
  if (/(?:2Z|ZZ|ZR|Z)/.test(s)) return { seal: "ZZ", sealRaw: written };
  return { seal: "open", sealRaw: null };
}

/**
 * Find a bearing designation (6000/6200/6300 series) in a part number or title
 * and read its seal from the suffix. Returns null when it isn't a bearing we know.
 */
export function parseBearing(input: string | null | undefined): ParsedBearing | null {
  if (!input) return null;
  const text = input.trim().toUpperCase();
  const re = /(^|[^A-Z0-9])(6[0-3]\d{2})(?=$|[^0-9])(?:\s*[-/]?\s*([A-Z0-9/]{0,10}))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const designation = m[2]!;
    const d = BEARING_TABLE[designation];
    if (!d) continue;
    const suffix = (m[3] ?? "").trim();
    const { seal, sealRaw } = classifySeal(suffix);
    return { ...d, seal, sealRaw };
  }
  return null;
}

export type SealCompatibility = {
  compatible: boolean;
  exact: boolean;
  description: string;
  warning: string | null;
};

/** Rule table for seal substitutions. */
export function compareSeals(requested: BearingSeal, candidate: BearingSeal): SealCompatibility {
  if (requested === candidate) {
    return { compatible: true, exact: true, description: `Same seal type: ${SEAL_LABELS[candidate]}`, warning: null };
  }
  if (requested === "open") {
    return {
      compatible: true,
      exact: false,
      description: candidate === "2RS" ? "Rubber sealed instead of open — better protection, same dimensions" : "Metal shielded instead of open — same dimensions",
      warning: null,
    };
  }
  if (candidate === "open") {
    return {
      compatible: false,
      exact: false,
      description: `Open bearing has no seal — ${SEAL_LABELS[requested]} is required`,
      warning: "Not recommended: the requested bearing is sealed and this substitute is open.",
    };
  }
  if (requested === "2RS" && candidate === "ZZ") {
    return {
      compatible: true,
      exact: false,
      description: "Metal shield (ZZ) instead of rubber seal (2RS) — check dust and water exposure",
      warning: "Metal shield instead of rubber seal — check dust/water exposure at the machine.",
    };
  }
  return {
    compatible: true,
    exact: false,
    description: "Rubber sealed (2RS) instead of metal shield (ZZ) — better dust/water protection",
    warning: null,
  };
}

export type BearingComparison = {
  boreMm: { requested: number; candidate: number; matches: boolean };
  odMm: { requested: number; candidate: number; matches: boolean };
  widthMm: { requested: number; candidate: number; matches: boolean };
  seal: {
    requested: BearingSeal;
    candidate: BearingSeal;
    requestedLabel: string;
    candidateLabel: string;
    requestedRaw: string | null;
    candidateRaw: string | null;
    matches: boolean;
    compatible: boolean;
    note: string;
  };
};

export type CandidateBearing = {
  partNumber: string;
  brand: string | null;
  designation: string;
  boreMm: number;
  odMm: number;
  widthMm: number;
  seal: BearingSeal;
  sealRaw: string | null;
  matchType: "catalog_cross_reference" | "catalog_alias" | "catalog_dimension" | "seal_variant" | "dimension_match";
  note: string | null;
};

export type AlternativeMatch = {
  candidate: CandidateBearing;
  verified: boolean;
  comparison: BearingComparison;
  why: string[];
  warning: string | null;
};

/** Compare a rule candidate against the requested bearing and explain exactly what matches. */
export function compareBearing(requested: ParsedBearing, candidate: CandidateBearing): AlternativeMatch {
  const seal = compareSeals(requested.seal, candidate.seal);
  const boreOk = requested.boreMm === candidate.boreMm;
  const odOk = requested.odMm === candidate.odMm;
  const widthOk = requested.widthMm === candidate.widthMm;
  const verified = boreOk && odOk && widthOk && seal.compatible;
  const why: string[] = [];
  if (boreOk) why.push(`Inner diameter matches: ${candidate.boreMm} mm`);
  if (odOk) why.push(`Outer diameter matches: ${candidate.odMm} mm`);
  if (widthOk) why.push(`Width matches: ${candidate.widthMm} mm`);
  why.push(seal.description);
  if (candidate.note) why.push(candidate.note);
  return {
    candidate,
    verified,
    comparison: {
      boreMm: { requested: requested.boreMm, candidate: candidate.boreMm, matches: boreOk },
      odMm: { requested: requested.odMm, candidate: candidate.odMm, matches: odOk },
      widthMm: { requested: requested.widthMm, candidate: candidate.widthMm, matches: widthOk },
      seal: {
        requested: requested.seal,
        candidate: candidate.seal,
        requestedLabel: SEAL_LABELS[requested.seal],
        candidateLabel: SEAL_LABELS[candidate.seal],
        requestedRaw: requested.sealRaw,
        candidateRaw: candidate.sealRaw,
        matches: requested.seal === candidate.seal,
        compatible: seal.compatible,
        note: seal.description,
      },
    },
    why,
    warning: seal.warning,
  };
}

export function sealVariantPartNumber(designation: string, seal: BearingSeal): string {
  if (seal === "2RS") return `${designation}-2RS`;
  if (seal === "ZZ") return `${designation}-ZZ`;
  return designation;
}

export type QuoteSubstituteEvaluation = {
  /** True when the buyer must get a technician's approval before accepting this quote. */
  requiresApproval: boolean;
  /** Rule verification of the quoted bearing against the requested bearing (null when not a bearing comparison). */
  verified: boolean | null;
  comparison: BearingComparison | null;
  why: string[];
  warning: string | null;
};

/**
 * Decide whether a quote is a substitute that needs technician approval, and
 * (when both sides parse as bearings) attach the exact dimension/seal check.
 *
 * A quote needs approval when the supplier flags it as an equivalent part, or
 * when the rule engine sees that the quoted bearing designation/seal differs
 * from what the buyer asked for.
 */
export function evaluateQuoteSubstitute(input: {
  request: { rawPartNumber?: string | null; title?: string | null; description?: string | null };
  quote: { partNumber?: string | null; partDescription?: string | null; isEquivalent?: boolean | null; brandText?: string | null };
}): QuoteSubstituteEvaluation {
  const requested =
    parseBearing(input.request.rawPartNumber) ?? parseBearing(input.request.title) ?? parseBearing(input.request.description);
  const quoted = parseBearing(input.quote.partNumber) ?? parseBearing(input.quote.partDescription);
  const flagged = Boolean(input.quote.isEquivalent);

  if (requested && quoted) {
    const match = compareBearing(requested, {
      partNumber: input.quote.partNumber ?? input.quote.partDescription ?? quoted.designation,
      brand: input.quote.brandText ?? null,
      designation: quoted.designation,
      boreMm: quoted.boreMm,
      odMm: quoted.odMm,
      widthMm: quoted.widthMm,
      seal: quoted.seal,
      sealRaw: quoted.sealRaw,
      matchType: "dimension_match",
      note: null,
    });
    const differs = requested.designation !== quoted.designation || requested.seal !== quoted.seal;
    const requiresApproval = flagged || differs;
    if (!requiresApproval) {
      return { requiresApproval: false, verified: null, comparison: null, why: [], warning: null };
    }
    return {
      requiresApproval: true,
      verified: match.verified,
      comparison: match.comparison,
      why: match.why,
      warning:
        match.warning ??
        (match.verified ? null : "The quoted bearing's dimensions do not match the requested bearing. Check before ordering."),
    };
  }

  if (flagged) {
    return {
      requiresApproval: true,
      verified: null,
      comparison: null,
      why: ["The supplier marked this as an equivalent part."],
      warning: "This is an equivalent part. A technician must verify that it fits the machine before ordering.",
    };
  }

  return { requiresApproval: false, verified: null, comparison: null, why: [], warning: null };
}

/**
 * Deterministic table-only alternatives: the same designation with other
 * compatible seals, plus any table bearing with identical dimensions.
 */
export function tableAlternatives(requested: ParsedBearing): CandidateBearing[] {
  const out: CandidateBearing[] = [];
  for (const seal of ["2RS", "ZZ", "open"] as const) {
    if (seal === requested.seal) continue;
    if (!compareSeals(requested.seal, seal).compatible) continue;
    out.push({
      partNumber: sealVariantPartNumber(requested.designation, seal),
      brand: null,
      designation: requested.designation,
      boreMm: requested.boreMm,
      odMm: requested.odMm,
      widthMm: requested.widthMm,
      seal,
      sealRaw: seal === "open" ? null : seal,
      matchType: "seal_variant",
      note: `Same ${requested.designation} dimensions with a different seal`,
    });
  }
  for (const d of Object.values(BEARING_TABLE)) {
    if (d.designation === requested.designation) continue;
    if (d.boreMm !== requested.boreMm || d.odMm !== requested.odMm || d.widthMm !== requested.widthMm) continue;
    out.push({
      partNumber: sealVariantPartNumber(d.designation, requested.seal),
      brand: null,
      designation: d.designation,
      boreMm: d.boreMm,
      odMm: d.odMm,
      widthMm: d.widthMm,
      seal: requested.seal,
      sealRaw: requested.seal === "open" ? null : requested.seal,
      matchType: "dimension_match",
      note: `${d.designation} has the same boundary dimensions (${d.boreMm}×${d.odMm}×${d.widthMm} mm)`,
    });
  }
  return out;
}

/** Build a candidate from a catalog part number / alias, falling back to catalog specs. */
export function candidateFromCatalog(input: {
  partNumber: string;
  brand: string | null;
  specs?: Record<string, string | number | boolean>;
  matchType: CandidateBearing["matchType"];
  note?: string | null;
}): (CandidateBearing & { sealRaw: string | null }) | null {
  const parsed = parseBearing(input.partNumber);
  const specs = input.specs ?? {};
  const bore = parsed?.boreMm ?? (typeof specs.boreMm === "number" ? specs.boreMm : null);
  const od = parsed?.odMm ?? (typeof specs.odMm === "number" ? specs.odMm : null);
  const width = parsed?.widthMm ?? (typeof specs.widthMm === "number" ? specs.widthMm : null);
  if (bore == null || od == null || width == null) return null;
  const specSeal = typeof specs.seal === "string" ? classifySeal(specs.seal) : null;
  const seal = parsed ? parsed.seal : specSeal ? specSeal.seal : "open";
  const sealRaw = parsed?.sealRaw ?? specSeal?.sealRaw ?? null;
  return {
    partNumber: input.partNumber.trim(),
    brand: input.brand,
    designation: parsed?.designation ?? input.partNumber.trim().toUpperCase(),
    boreMm: bore,
    odMm: od,
    widthMm: width,
    seal,
    sealRaw,
    matchType: input.matchType,
    note: input.note ?? null,
  };
}
