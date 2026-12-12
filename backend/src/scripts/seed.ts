/**
 * Reference data for launch: Nagpur-region industrial areas, part categories (with HSN hints),
 * common brands, and a starter catalog with real cross-brand equivalents.
 * Idempotent — safe to run repeatedly.  Usage: bun run db:seed
 */
import { eq } from "drizzle-orm";
import { db, pool } from "../db";
import { brand, industrialArea, part, partAlias, partCategory } from "../db/schema";
import { normalizePartNumber, slugify } from "../lib/parts";

const AREAS = [
  { name: "MIDC Hingna", authority: "MIDC", city: "Nagpur", district: "Nagpur", centerLat: 21.1015, centerLng: 78.9806, radiusKm: 6, isLive: true },
  { name: "MIDC Butibori", authority: "MIDC", city: "Butibori", district: "Nagpur", centerLat: 20.9437, centerLng: 78.9493, radiusKm: 8, isLive: false },
  { name: "MIHAN SEZ", authority: "MADC", city: "Nagpur", district: "Nagpur", centerLat: 21.0570, centerLng: 79.0520, radiusKm: 7, isLive: false },
  { name: "MIDC Kalmeshwar", authority: "MIDC", city: "Kalmeshwar", district: "Nagpur", centerLat: 21.2330, centerLng: 78.9180, radiusKm: 4, isLive: false },
];

const CATEGORIES: [string, string | null, string[]][] = [
  ["Bearings", "8482", ["Ball bearings", "Roller bearings", "Pillow blocks & housings"]],
  ["Belts & pulleys", "4010", ["V-belts", "Timing belts", "Pulleys"]],
  ["Sensors", "9031", ["Proximity sensors", "Photoelectric sensors", "Temperature sensors", "Pressure sensors", "Encoders"]],
  ["Valves", "8481", ["Solenoid valves", "Ball valves", "Check valves"]],
  ["Pneumatics", "8412", ["Cylinders", "FRL units", "Fittings & tubing"]],
  ["Hydraulics", "8412", ["Hydraulic pumps", "Hydraulic valves", "Hoses & fittings"]],
  ["Motors & drives", "8501", ["AC motors", "Servo motors", "VFDs / AC drives", "Gear motors"]],
  ["Electrical & switchgear", "8536", ["Contactors", "Relays", "MCB / MCCB", "Push buttons & indicators"]],
  ["PLC & automation", "8537", ["PLC CPUs", "I/O modules", "HMIs", "Power supplies"]],
  ["Seals & gaskets", "4016", ["Oil seals", "O-rings", "Mechanical seals"]],
  ["Power transmission", "8483", ["Couplings", "Gears", "Chains & sprockets", "Gearboxes"]],
  ["Pumps", "8413", ["Centrifugal pumps", "Coolant pumps"]],
  ["Filters", "8421", ["Oil filters", "Air filters"]],
  ["Fasteners", "7318", []],
  ["Heating & thermal", "8516", ["Heaters", "Thermocouples", "Temperature controllers"]],
];

const BRANDS = [
  "SKF", "FAG", "NBC", "NSK", "NTN", "Timken", "ZKL", "Gates", "Fenner", "Omron", "Siemens", "Festo", "Schneider Electric",
  "ABB", "Danfoss", "Parker", "Bosch Rexroth", "Yuken", "L&T", "Havells", "Mitsubishi Electric", "Delta", "Allen-Bradley",
  "Autonics", "Janatics", "SMC", "Pepperl+Fuchs", "Sick", "Crompton Greaves", "Kirloskar", "Lovejoy", "Rossi", "Bonfiglioli",
];

/** Starter catalog. Aliases include true cross-brand equivalents (same dimensions + seal type). */
const PARTS: { brand: string; pn: string; name: string; cat: string; hsn: string; specs: Record<string, string | number>; aliases?: [string, "cross_reference" | "local_name" | "superseded_by"][] }[] = [
  { brand: "SKF", pn: "6205-2RSH", name: "Deep groove ball bearing 25×52×15, rubber sealed", cat: "Ball bearings", hsn: "84821011", specs: { boreMm: 25, odMm: 52, widthMm: 15, seal: "2RS" },
    aliases: [["6205-2RS", "local_name"], ["6205-2RSR", "cross_reference"], ["6205DDU", "cross_reference"], ["6205LLU", "cross_reference"], ["6205 2RS", "local_name"]] },
  { brand: "SKF", pn: "6206-2Z", name: "Deep groove ball bearing 30×62×16, metal shielded", cat: "Ball bearings", hsn: "84821011", specs: { boreMm: 30, odMm: 62, widthMm: 16, seal: "ZZ" },
    aliases: [["6206ZZ", "cross_reference"], ["6206-2ZR", "cross_reference"], ["6206Z", "local_name"]] },
  { brand: "SKF", pn: "UCP208", name: "Pillow block bearing unit, 40 mm shaft", cat: "Pillow blocks & housings", hsn: "84832000", specs: { shaftMm: 40 }, aliases: [["P208", "local_name"], ["UC208 + P208", "local_name"]] },
  { brand: "FAG", pn: "22216-E1-K", name: "Spherical roller bearing 80×140×33, tapered bore", cat: "Roller bearings", hsn: "84823000", specs: { boreMm: 80, odMm: 140, widthMm: 33 }, aliases: [["22216EK", "cross_reference"], ["22216 CCK/W33", "cross_reference"]] },
  { brand: "Fenner", pn: "B-52", name: "Classical V-belt B section, 52 inch", cat: "V-belts", hsn: "40103290", specs: { section: "B", lengthIn: 52 }, aliases: [["B52", "local_name"], ["B 52", "local_name"]] },
  { brand: "Gates", pn: "8MGT-1200-30", name: "PowerGrip GT timing belt 8 mm pitch, 1200 mm, 30 mm wide", cat: "Timing belts", hsn: "40103990", specs: { pitchMm: 8, lengthMm: 1200, widthMm: 30 } },
  { brand: "Omron", pn: "E2E-X5ME1", name: "Inductive proximity sensor M18, 5 mm, NPN NO", cat: "Proximity sensors", hsn: "85365090", specs: { thread: "M18", rangeMm: 5, output: "NPN NO" }, aliases: [["E2E X5ME1", "local_name"]] },
  { brand: "Autonics", pn: "PR18-8DN", name: "Inductive proximity sensor M18, 8 mm, NPN NO", cat: "Proximity sensors", hsn: "85365090", specs: { thread: "M18", rangeMm: 8, output: "NPN NO" } },
  { brand: "Omron", pn: "E3Z-D61", name: "Diffuse photoelectric sensor, 100 mm, NPN", cat: "Photoelectric sensors", hsn: "85414900", specs: { rangeMm: 100, output: "NPN" } },
  { brand: "Siemens", pn: "3RT2026-1AP00", name: "Contactor 25 A AC-3, 11 kW, 230 V AC coil", cat: "Contactors", hsn: "85364900", specs: { amps: 25, kw: 11, coilV: "230 AC" } },
  { brand: "Schneider Electric", pn: "LC1D25M7", name: "TeSys D contactor 25 A, 220 V AC coil", cat: "Contactors", hsn: "85364900", specs: { amps: 25, coilV: "220 AC" } },
  { brand: "Siemens", pn: "6ES7214-1AG40-0XB0", name: "S7-1200 CPU 1214C DC/DC/DC", cat: "PLC CPUs", hsn: "85371000", specs: { di: 14, do: 10, ai: 2 }, aliases: [["CPU 1214C", "local_name"]] },
  { brand: "Delta", pn: "VFD037EL43A", name: "VFD-EL AC drive 3.7 kW, 3-phase 415 V", cat: "VFDs / AC drives", hsn: "85044090", specs: { kw: 3.7, input: "3ph 415V" } },
  { brand: "Festo", pn: "DSBC-50-100-PPVA-N3", name: "ISO 15552 pneumatic cylinder 50 bore × 100 stroke", cat: "Cylinders", hsn: "84123100", specs: { boreMm: 50, strokeMm: 100 } },
  { brand: "Janatics", pn: "A51 050 0100", name: "Pneumatic cylinder 50 bore × 100 stroke (ISO)", cat: "Cylinders", hsn: "84123100", specs: { boreMm: 50, strokeMm: 100 } },
  { brand: "Parker", pn: "D1VW001CNJW", name: "Directional control valve CETOP 3 / NG6, 24 V DC", cat: "Hydraulic valves", hsn: "84812000", specs: { size: "NG6", coilV: "24 DC" } },
  { brand: "Lovejoy", pn: "L-100", name: "Jaw coupling hub L-100", cat: "Couplings", hsn: "84836090", specs: { size: "L100" }, aliases: [["L100", "local_name"]] },
];

async function main() {
  for (const a of AREAS) {
    await db.insert(industrialArea).values({ ...a, slug: slugify(a.name), state: "Maharashtra", stateCode: "27" }).onConflictDoNothing();
  }

  const catIds = new Map<string, string>();
  let order = 0;
  for (const [name, hsn, children] of CATEGORIES) {
    await db.insert(partCategory).values({ name, slug: slugify(name), hsnHint: hsn, sortOrder: order++ }).onConflictDoNothing();
    const [parent] = await db.select().from(partCategory).where(eq(partCategory.slug, slugify(name)));
    catIds.set(name, parent!.id);
    for (const [i, c] of children.entries()) {
      await db.insert(partCategory).values({ name: c, slug: slugify(`${name}-${c}`), parentId: parent!.id, hsnHint: hsn, sortOrder: i }).onConflictDoNothing();
      const [child] = await db.select().from(partCategory).where(eq(partCategory.slug, slugify(`${name}-${c}`)));
      catIds.set(c, child!.id);
    }
  }

  const brandIds = new Map<string, string>();
  for (const b of BRANDS) {
    await db.insert(brand).values({ name: b, slug: slugify(b), isVerified: true }).onConflictDoNothing();
    const [row] = await db.select().from(brand).where(eq(brand.slug, slugify(b)));
    brandIds.set(b, row!.id);
  }

  for (const p of PARTS) {
    const n = normalizePartNumber(p.pn)!;
    await db
      .insert(part)
      .values({ brandId: brandIds.get(p.brand), categoryId: catIds.get(p.cat), partNumber: p.pn, normalizedPartNumber: n, name: p.name, hsnCode: p.hsn, specs: p.specs, isVerified: true })
      .onConflictDoNothing();
    const [row] = await db.select({ id: part.id }).from(part).where(eq(part.normalizedPartNumber, n));
    for (const [alias, kind] of p.aliases ?? []) {
      await db.insert(partAlias).values({ partId: row!.id, alias, normalizedAlias: normalizePartNumber(alias)!, kind }).onConflictDoNothing();
    }
  }
  console.log(`Seeded ${AREAS.length} areas, ${catIds.size} categories, ${brandIds.size} brands, ${PARTS.length} parts`);
  await pool.end();
}

await main();
