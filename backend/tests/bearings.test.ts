import { describe, expect, test } from "bun:test";
import {
  compareBearing,
  compareSeals,
  evaluateQuoteSubstitute,
  parseBearing,
  tableAlternatives,
} from "../src/lib/bearings";

describe("V4 bearing table and rules", () => {
  test("parses common 6205 designations and seal families", () => {
    const rs = parseBearing("6205-2RSH")!;
    expect(rs).toMatchObject({ designation: "6205", series: "6200", boreMm: 25, odMm: 52, widthMm: 15, seal: "2RS", sealRaw: "2RSH" });
    expect(parseBearing("SKF 6206-2Z")!.seal).toBe("ZZ");
    expect(parseBearing("6205")!.seal).toBe("open");
    expect(parseBearing("6205DDU")!.seal).toBe("2RS");
    expect(parseBearing("B-52")).toBeNull();
  });

  test("seal compatibility rules", () => {
    expect(compareSeals("2RS", "2RS")).toMatchObject({ compatible: true, exact: true });
    expect(compareSeals("open", "2RS")).toMatchObject({ compatible: true, exact: false });
    expect(compareSeals("2RS", "open")).toMatchObject({ compatible: false });
    expect(compareSeals("2RS", "ZZ")).toMatchObject({ compatible: true, exact: false });
    expect(compareSeals("2RS", "ZZ").warning).toContain("dust");
    expect(compareSeals("ZZ", "2RS").warning).toBeNull();
  });

  test("unavailable 6205-2RS gets verified table alternatives", () => {
    const requested = parseBearing("6205-2RS")!;
    const alts = tableAlternatives(requested);
    expect(alts.some((a) => a.partNumber === "6205-ZZ")).toBe(true);
    // Sealed → open is not offered.
    expect(alts.some((a) => a.partNumber === "6205")).toBe(false);
    const match = compareBearing(requested, alts.find((a) => a.partNumber === "6205-ZZ")!);
    expect(match.verified).toBe(true);
    expect(match.comparison.boreMm).toEqual({ requested: 25, candidate: 25, matches: true });
    expect(match.comparison.odMm).toEqual({ requested: 52, candidate: 52, matches: true });
    expect(match.comparison.widthMm).toEqual({ requested: 15, candidate: 15, matches: true });
    expect(match.warning).toContain("Metal shield");

    // Open request can be upgraded to either sealed type.
    const openAlts = tableAlternatives(parseBearing("6205")!);
    expect(openAlts.map((a) => a.partNumber).sort()).toEqual(["6205-2RS", "6205-ZZ"]);
  });

  test("equivalent quote requires technician approval and carries dimension comparison", () => {
    const check = evaluateQuoteSubstitute({
      request: { rawPartNumber: "6205-2RSR", title: "Bearing for conveyor drive" },
      quote: { partNumber: "6205-2RSH", partDescription: "SKF 6205-2RSH", isEquivalent: true },
    });
    expect(check.requiresApproval).toBe(true);
    expect(check.verified).toBe(true);
    expect(check.comparison?.boreMm.matches).toBe(true);
    expect(check.comparison?.seal.matches).toBe(true);
  });

  test("same bearing without equivalent flag needs no approval", () => {
    const check = evaluateQuoteSubstitute({
      request: { rawPartNumber: "6205-2RSR" },
      quote: { partNumber: "6205-2RSR", isEquivalent: false },
    });
    expect(check.requiresApproval).toBe(false);
  });

  test("non-bearing equivalent and mismatched bearing quotes are flagged", () => {
    const belt = evaluateQuoteSubstitute({
      request: { title: "V belt B-52" },
      quote: { partDescription: "Equivalent V belt", isEquivalent: true },
    });
    expect(belt.requiresApproval).toBe(true);
    expect(belt.verified).toBeNull();
    expect(belt.warning).toContain("equivalent part");

    const mismatched = evaluateQuoteSubstitute({
      request: { rawPartNumber: "6205-2RS" },
      quote: { partNumber: "6204-2RS" },
    });
    expect(mismatched.requiresApproval).toBe(true);
    expect(mismatched.verified).toBe(false);
    expect(mismatched.comparison?.boreMm.matches).toBe(false);

    const sealedForOpen = evaluateQuoteSubstitute({
      request: { rawPartNumber: "6205-2RS" },
      quote: { partNumber: "6205" },
    });
    expect(sealedForOpen.requiresApproval).toBe(true);
    expect(sealedForOpen.verified).toBe(false);
    expect(sealedForOpen.warning).toContain("Not recommended");
  });
});
