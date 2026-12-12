import { describe, expect, test } from "bun:test";
import { gstinChecksum, normalizeIndianMobile, validateGstin } from "../src/lib/validators/india";
import { computeTotals } from "../src/lib/money";
import { parseCsv } from "../src/lib/csv";
import { normalizePartNumber, toTsQuery } from "../src/lib/parts";
import { roleAllows } from "../src/lib/permissions";

export function makeGstin(state: string, pan: string, entity = "1") {
  const base = `${state}${pan}${entity}Z`;
  return base + gstinChecksum(base);
}

describe("GSTIN", () => {
  test("accepts a known-valid GSTIN", () => {
    expect(validateGstin("27AAPFU0939F1ZV").ok).toBe(true);
  });
  test("rejects bad checksum, bad state, bad format", () => {
    expect(validateGstin("27AAPFU0939F1ZX").ok).toBe(false);
    expect(validateGstin("45AAPFU0939F1ZV").ok).toBe(false);
    expect(validateGstin("27AAPFU0939F1Z").ok).toBe(false);
  });
  test("derives PAN and state", () => {
    const r = validateGstin(" 27aapfu0939f1zv ");
    expect(r).toEqual({ ok: true, gstin: "27AAPFU0939F1ZV", stateCode: "27", pan: "AAPFU0939F" });
  });
});

test("Indian mobile normalisation", () => {
  expect(normalizeIndianMobile("98765 43210")).toBe("+919876543210");
  expect(normalizeIndianMobile("+91-98765-43210")).toBe("+919876543210");
  expect(normalizeIndianMobile("09876543210")).toBe("+919876543210");
  expect(normalizeIndianMobile("12345")).toBeNull();
  expect(normalizeIndianMobile("5876543210")).toBeNull();
});

describe("GST totals", () => {
  test("intra-state splits CGST/SGST", () => {
    const t = computeTotals({ quantity: 2, unitPricePaise: 45000, gstRatePercent: 18, deliveryFeePaise: 10000, sellerStateCode: "27", buyerStateCode: "27" });
    expect(t.subtotalPaise).toBe(90000);
    expect(t.cgstPaise + t.sgstPaise).toBe(18000);
    expect(t.igstPaise).toBe(0);
    expect(t.totalPaise).toBe(118000);
  });
  test("inter-state uses IGST; odd paise handled", () => {
    const t = computeTotals({ quantity: 1, unitPricePaise: 333, gstRatePercent: 5, deliveryFeePaise: 0, sellerStateCode: "27", buyerStateCode: "24" });
    expect(t.igstPaise).toBe(17);
    expect(t.cgstPaise).toBe(0);
    expect(t.totalPaise).toBe(350);
  });
});

test("CSV parser handles quotes, semicolons, CRLF, BOM", () => {
  expect(parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
  expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
});

test("part number normalisation", () => {
  expect(normalizePartNumber("6205-2RS/C3")).toBe("62052RSC3");
  expect(normalizePartNumber(" b 52 ")).toBe("B52");
  expect(normalizePartNumber("-")).toBeNull();
  expect(toTsQuery("SKF 6205 & drop;")).toBe("skf:* & 6205:* & drop:*");
});

test("RBAC: shop-floor roles can't spend money", () => {
  expect(roleAllows("maintenance", { request: ["create"] })).toBe(true);
  expect(roleAllows("maintenance", { purchase: ["accept_quote"] })).toBe(false);
  expect(roleAllows("store_keeper", { inventory: ["import"] })).toBe(true);
  expect(roleAllows("sales", { quote: ["create"] })).toBe(true);
  expect(roleAllows("sales", { purchase: ["accept_quote"] })).toBe(false);
  expect(roleAllows("viewer", { inventory: ["create"] })).toBe(false);
  expect(roleAllows("procurement,sales", { purchase: ["accept_quote"] })).toBe(true);
  expect(roleAllows("unknown", { inventory: ["read"] })).toBe(false);
});
