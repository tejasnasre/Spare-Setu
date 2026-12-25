/**
 * Seed script: reference data + demo accounts + businesses + inventory.
 *
 * Creates a realistic local dataset matching the e-DUKAAN-style flow:
 * - Categories, brands, catalog parts (reference data)
 * - User accounts with known passwords for every role
 * - Businesses (factories, dealers, repair shops) with KYB-verified profiles
 * - Inventory items across those businesses
 *
 * Idempotent — safe to run repeatedly.  Usage: bun run db:seed
 *
 * --reference-only (used by `prod:seed`, and the default when NODE_ENV=production) stops
 * after the reference data.
 * --with-demo (used by `prod:seed:demo`) seeds the full demo dataset on production too;
 * requires SEED_DEMO_PASSWORD so the accounts don't share the public dev password.
 */
import { eq, sql } from "drizzle-orm";
import { client, db } from "../db";
import {
  account,
  brand,
  businessBrand,
  businessCategory,
  businessProfile,
  industrialArea,
  inventoryItem,
  inventoryMedia,
  mediaAsset,
  member,
  organization,
  part,
  partAlias,
  partCategory,
  searchLog,
  user,
} from "../db/schema";
import { normalizePartNumber, slugify } from "../lib/parts";
import { gstinChecksum } from "../lib/validators/india";
import { SEED_IMAGES } from "./seed-images";

// ================================================================ reference data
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

// ================================================================ demo accounts
// All use the same password for easy testing
const DEMO_PASSWORD = "SpareSetu@123";

/** Build a valid GSTIN for Maharashtra (27) with correct checksum. */
function makeGstin(pan: string, entityNum = "1Z"): string {
  const base = `27${pan}${entityNum}`;
  return base + gstinChecksum(base);
}

type SeedUser = {
  name: string;
  email: string;
  phone: string;
  platformRole?: "admin" | "verifier";
};

type SeedBusiness = {
  displayName: string;
  legalName: string;
  type: "manufacturer" | "dealer" | "distributor" | "repair_shop";
  constitution: "proprietorship" | "partnership" | "private_limited" | "llp";
  pan: string;
  lat: number;
  lng: number;
  city: string;
  pincode: string;
  phone: string;
  email: string;
  categories: string[];
  brands: string[];
  owner: string; // email of the owner user
  members?: { email: string; role: string }[];
};

const SEED_USERS: SeedUser[] = [
  // Factory owners / admins
  { name: "Rajesh Patil", email: "rajesh@hingnaworks.test", phone: "+919876543210" },
  { name: "Suresh Deshmukh", email: "suresh@precisionmfg.test", phone: "+919876543211" },
  // Procurement
  { name: "Priya Sharma", email: "priya@hingnaworks.test", phone: "+919876543212" },
  // Maintenance
  { name: "Vinod Kumar", email: "vinod@hingnaworks.test", phone: "+919876543213" },
  // Store keeper
  { name: "Ganesh Wagh", email: "ganesh@hingnaworks.test", phone: "+919876543214" },
  // Dealer owners
  { name: "Amit Jain", email: "amit@nagpurbearings.test", phone: "+919876543215" },
  { name: "Rahul Agarwal", email: "rahul@industrialsupply.test", phone: "+919876543216" },
  // Dealer sales
  { name: "Santosh Yadav", email: "santosh@nagpurbearings.test", phone: "+919876543217" },
  // Repair shop
  { name: "Manoj Thakre", email: "manoj@motorrepair.test", phone: "+919876543218" },
  // Platform staff
  { name: "Anita Verma", email: "anita@sparesetu.test", phone: "+919876543219", platformRole: "admin" },
  { name: "Deepak Gupta", email: "deepak@sparesetu.test", phone: "+919876543220", platformRole: "verifier" },
  // Additional factory
  { name: "Nitin Raut", email: "nitin@autocomp.test", phone: "+919876543221" },
  // Viewer (accountant)
  { name: "Meena Kulkarni", email: "meena@hingnaworks.test", phone: "+919876543222" },
];

const SEED_BUSINESSES: SeedBusiness[] = [
  {
    displayName: "Hingna Engineering Works",
    legalName: "Hingna Engineering Works Pvt. Ltd.",
    type: "manufacturer",
    constitution: "private_limited",
    pan: "AABCH1234E",
    lat: 21.1020,
    lng: 78.9810,
    city: "Nagpur",
    pincode: "440016",
    phone: "+919876543210",
    email: "factory@hingnaworks.test",
    categories: ["Bearings", "Belts & pulleys", "Motors & drives", "Electrical & switchgear"],
    brands: ["SKF", "FAG", "Fenner", "Siemens", "Schneider Electric"],
    owner: "rajesh@hingnaworks.test",
    members: [
      { email: "priya@hingnaworks.test", role: "procurement" },
      { email: "vinod@hingnaworks.test", role: "maintenance" },
      { email: "ganesh@hingnaworks.test", role: "store_keeper" },
      { email: "meena@hingnaworks.test", role: "viewer" },
    ],
  },
  {
    displayName: "Precision Manufacturing Co.",
    legalName: "Precision Manufacturing Co.",
    type: "manufacturer",
    constitution: "proprietorship",
    pan: "BXXPS4321F",
    lat: 21.0980,
    lng: 78.9750,
    city: "Nagpur",
    pincode: "440016",
    phone: "+919876543211",
    email: "info@precisionmfg.test",
    categories: ["Bearings", "Seals & gaskets", "Hydraulics", "PLC & automation"],
    brands: ["NSK", "NTN", "Parker", "Delta"],
    owner: "suresh@precisionmfg.test",
  },
  {
    displayName: "Nagpur Bearings & Industrial Supplies",
    legalName: "Nagpur Bearings & Industrial Supplies",
    type: "dealer",
    constitution: "partnership",
    pan: "AANFN5678G",
    lat: 21.1050,
    lng: 78.9830,
    city: "Nagpur",
    pincode: "440016",
    phone: "+919876543215",
    email: "sales@nagpurbearings.test",
    categories: ["Bearings", "Seals & gaskets", "Belts & pulleys", "Power transmission"],
    brands: ["SKF", "FAG", "NBC", "NSK", "NTN", "Timken", "Fenner", "Gates", "Lovejoy"],
    owner: "amit@nagpurbearings.test",
    members: [
      { email: "santosh@nagpurbearings.test", role: "sales" },
    ],
  },
  {
    displayName: "Central Industrial Supply Co.",
    legalName: "Central Industrial Supply Co. LLP",
    type: "distributor",
    constitution: "llp",
    pan: "AADFC9876H",
    lat: 21.1100,
    lng: 78.9900,
    city: "Nagpur",
    pincode: "440016",
    phone: "+919876543216",
    email: "orders@industrialsupply.test",
    categories: ["Sensors", "PLC & automation", "Electrical & switchgear", "Motors & drives", "Pneumatics"],
    brands: ["Omron", "Siemens", "Schneider Electric", "ABB", "Festo", "Autonics", "Delta"],
    owner: "rahul@industrialsupply.test",
  },
  {
    displayName: "Manoj Motor Rewinding & Repair",
    legalName: "Manoj Motor Rewinding & Repair",
    type: "repair_shop",
    constitution: "proprietorship",
    pan: "BXXPT7654J",
    lat: 21.0990,
    lng: 78.9780,
    city: "Nagpur",
    pincode: "440016",
    phone: "+919876543218",
    email: "manoj@motorrepair.test",
    categories: ["Motors & drives", "Bearings", "Electrical & switchgear"],
    brands: ["Crompton Greaves", "Kirloskar", "ABB", "SKF"],
    owner: "manoj@motorrepair.test",
  },
  {
    displayName: "AutoComp Industries",
    legalName: "AutoComp Industries Pvt. Ltd.",
    type: "manufacturer",
    constitution: "private_limited",
    pan: "AABCA5555K",
    lat: 21.0960,
    lng: 78.9700,
    city: "Nagpur",
    pincode: "440016",
    phone: "+919876543221",
    email: "info@autocomp.test",
    categories: ["Hydraulics", "Pneumatics", "Valves", "Filters"],
    brands: ["Parker", "Bosch Rexroth", "Festo", "Janatics", "SMC"],
    owner: "nitin@autocomp.test",
  },
];

// ================================================================ inventory items to seed per business
type SeedInventory = {
  business: string; // displayName
  items: {
    title: string;
    rawPartNumber?: string;
    brandText?: string;
    category: string;
    condition: "new" | "new_old_stock" | "refurbished" | "used_working";
    quantity: number;
    unitPricePaise?: number;
    hsnCode?: string;
  }[];
};

const SEED_INVENTORY: SeedInventory[] = [
  {
    business: "Hingna Engineering Works",
    items: [
      { title: "Deep groove ball bearing 6205-2RS", rawPartNumber: "6205-2RS", brandText: "SKF", category: "Ball bearings", condition: "new", quantity: 5, unitPricePaise: 45000, hsnCode: "84821011" },
      { title: "V-belt B-52 Fenner", rawPartNumber: "B-52", brandText: "Fenner", category: "V-belts", condition: "new", quantity: 3, unitPricePaise: 32000, hsnCode: "40103290" },
      { title: "Contactor 3RT2026 Siemens 25A", rawPartNumber: "3RT2026-1AP00", brandText: "Siemens", category: "Contactors", condition: "new_old_stock", quantity: 2, unitPricePaise: 285000, hsnCode: "85364900" },
      { title: "Proximity sensor E2E-X5ME1 Omron", rawPartNumber: "E2E-X5ME1", brandText: "Omron", category: "Proximity sensors", condition: "new", quantity: 4, unitPricePaise: 180000, hsnCode: "85365090" },
    ],
  },
  {
    business: "Precision Manufacturing Co.",
    items: [
      { title: "Spherical roller bearing 22216-E1-K FAG", rawPartNumber: "22216-E1-K", brandText: "FAG", category: "Roller bearings", condition: "new", quantity: 2, unitPricePaise: 850000, hsnCode: "84823000" },
      { title: "VFD Delta 3.7kW AC Drive", rawPartNumber: "VFD037EL43A", brandText: "Delta", category: "VFDs / AC drives", condition: "new", quantity: 1, unitPricePaise: 1250000, hsnCode: "85044090" },
      { title: "Oil seal 50x72x8 NOK", rawPartNumber: "50x72x8", brandText: "NOK", category: "Oil seals", condition: "new", quantity: 10, unitPricePaise: 15000, hsnCode: "40169300" },
      { title: "Hydraulic directional valve Parker NG6", rawPartNumber: "D1VW001CNJW", brandText: "Parker", category: "Hydraulic valves", condition: "new", quantity: 1, unitPricePaise: 2800000, hsnCode: "84812000" },
    ],
  },
  {
    business: "Nagpur Bearings & Industrial Supplies",
    items: [
      { title: "SKF 6205-2RSH Deep groove ball bearing", rawPartNumber: "6205-2RSH", brandText: "SKF", category: "Ball bearings", condition: "new", quantity: 50, unitPricePaise: 42000, hsnCode: "84821011" },
      { title: "SKF 6206-2Z Metal shielded bearing", rawPartNumber: "6206-2Z", brandText: "SKF", category: "Ball bearings", condition: "new", quantity: 30, unitPricePaise: 55000, hsnCode: "84821011" },
      { title: "FAG 6205-2RSR Ball bearing", rawPartNumber: "6205-2RSR", brandText: "FAG", category: "Ball bearings", condition: "new", quantity: 25, unitPricePaise: 38000, hsnCode: "84821011" },
      { title: "NBC 6205ZZ Bearing", rawPartNumber: "6205ZZ", brandText: "NBC", category: "Ball bearings", condition: "new", quantity: 100, unitPricePaise: 18000, hsnCode: "84821011" },
      { title: "NSK 6205DDU Sealed bearing", rawPartNumber: "6205DDU", brandText: "NSK", category: "Ball bearings", condition: "new", quantity: 40, unitPricePaise: 40000, hsnCode: "84821011" },
      { title: "NTN 6205LLU Bearing", rawPartNumber: "6205LLU", brandText: "NTN", category: "Ball bearings", condition: "new", quantity: 35, unitPricePaise: 39000, hsnCode: "84821011" },
      { title: "Timken 32208 Tapered roller bearing", rawPartNumber: "32208", brandText: "Timken", category: "Roller bearings", condition: "new", quantity: 15, unitPricePaise: 125000, hsnCode: "84823000" },
      { title: "UCP208 Pillow block SKF", rawPartNumber: "UCP208", brandText: "SKF", category: "Pillow blocks & housings", condition: "new", quantity: 20, unitPricePaise: 95000, hsnCode: "84832000" },
      { title: "Fenner B-52 V-Belt", rawPartNumber: "B-52", brandText: "Fenner", category: "V-belts", condition: "new", quantity: 25, unitPricePaise: 28000, hsnCode: "40103290" },
      { title: "Gates 8MGT timing belt 1200mm", rawPartNumber: "8MGT-1200-30", brandText: "Gates", category: "Timing belts", condition: "new", quantity: 5, unitPricePaise: 450000, hsnCode: "40103990" },
      { title: "Lovejoy L-100 Jaw coupling", rawPartNumber: "L-100", brandText: "Lovejoy", category: "Couplings", condition: "new", quantity: 15, unitPricePaise: 65000, hsnCode: "84836090" },
      { title: "O-ring kit assorted sizes NBR", category: "O-rings", condition: "new", quantity: 50, unitPricePaise: 25000, hsnCode: "40169300" },
    ],
  },
  {
    business: "Central Industrial Supply Co.",
    items: [
      { title: "Omron E2E-X5ME1 Proximity sensor NPN", rawPartNumber: "E2E-X5ME1", brandText: "Omron", category: "Proximity sensors", condition: "new", quantity: 20, unitPricePaise: 165000, hsnCode: "85365090" },
      { title: "Autonics PR18-8DN Proximity sensor", rawPartNumber: "PR18-8DN", brandText: "Autonics", category: "Proximity sensors", condition: "new", quantity: 30, unitPricePaise: 95000, hsnCode: "85365090" },
      { title: "Omron E3Z-D61 Photoelectric sensor", rawPartNumber: "E3Z-D61", brandText: "Omron", category: "Photoelectric sensors", condition: "new", quantity: 15, unitPricePaise: 310000, hsnCode: "85414900" },
      { title: "Siemens S7-1200 CPU 1214C", rawPartNumber: "6ES7214-1AG40-0XB0", brandText: "Siemens", category: "PLC CPUs", condition: "new", quantity: 3, unitPricePaise: 4500000, hsnCode: "85371000" },
      { title: "Schneider TeSys D LC1D25M7 Contactor 25A", rawPartNumber: "LC1D25M7", brandText: "Schneider Electric", category: "Contactors", condition: "new", quantity: 25, unitPricePaise: 220000, hsnCode: "85364900" },
      { title: "Siemens 3RT2026 Contactor 25A", rawPartNumber: "3RT2026-1AP00", brandText: "Siemens", category: "Contactors", condition: "new", quantity: 15, unitPricePaise: 275000, hsnCode: "85364900" },
      { title: "ABB AX25-30 Contactor", rawPartNumber: "AX25-30-10", brandText: "ABB", category: "Contactors", condition: "new", quantity: 20, unitPricePaise: 195000, hsnCode: "85364900" },
      { title: "Delta VFD-EL 3.7kW Drive", rawPartNumber: "VFD037EL43A", brandText: "Delta", category: "VFDs / AC drives", condition: "new", quantity: 5, unitPricePaise: 1180000, hsnCode: "85044090" },
      { title: "Festo DSBC-50-100 Pneumatic cylinder", rawPartNumber: "DSBC-50-100-PPVA-N3", brandText: "Festo", category: "Cylinders", condition: "new", quantity: 8, unitPricePaise: 1850000, hsnCode: "84123100" },
      { title: "Festo FRL unit MS6-LFR", rawPartNumber: "MS6-LFR-1/2-D7-C-R-V-AS", brandText: "Festo", category: "FRL units", condition: "new", quantity: 6, unitPricePaise: 950000, hsnCode: "84814090" },
      { title: "SMPS 24V 10A Meanwell", rawPartNumber: "MDR-240-24", brandText: "Meanwell", category: "Power supplies", condition: "new", quantity: 10, unitPricePaise: 350000, hsnCode: "85044090" },
    ],
  },
  {
    business: "Manoj Motor Rewinding & Repair",
    items: [
      { title: "Rewound 3-phase motor 5 HP Crompton", brandText: "Crompton Greaves", category: "AC motors", condition: "refurbished", quantity: 3, unitPricePaise: 1200000, hsnCode: "85011099" },
      { title: "Rewound motor 2 HP Kirloskar", brandText: "Kirloskar", category: "AC motors", condition: "refurbished", quantity: 2, unitPricePaise: 750000, hsnCode: "85011099" },
      { title: "Used ABB motor 10 HP", brandText: "ABB", category: "AC motors", condition: "used_working", quantity: 1, unitPricePaise: 2500000, hsnCode: "85011099" },
      { title: "SKF 6205-2RS bearing (surplus)", rawPartNumber: "6205-2RS", brandText: "SKF", category: "Ball bearings", condition: "new_old_stock", quantity: 8, unitPricePaise: 35000, hsnCode: "84821011" },
      { title: "Contactor LC1D18 used working", rawPartNumber: "LC1D18M7", brandText: "Schneider Electric", category: "Contactors", condition: "used_working", quantity: 4, unitPricePaise: 80000, hsnCode: "85364900" },
    ],
  },
  {
    business: "AutoComp Industries",
    items: [
      { title: "Parker D1VW hydraulic valve CETOP 3", rawPartNumber: "D1VW001CNJW", brandText: "Parker", category: "Hydraulic valves", condition: "new", quantity: 3, unitPricePaise: 2750000, hsnCode: "84812000" },
      { title: "Bosch Rexroth 4WE6 directional valve", rawPartNumber: "4WE6D6X/EG24N9K4", brandText: "Bosch Rexroth", category: "Hydraulic valves", condition: "new", quantity: 2, unitPricePaise: 3500000, hsnCode: "84812000" },
      { title: "Janatics pneumatic cylinder 50x100", rawPartNumber: "A51 050 0100", brandText: "Janatics", category: "Cylinders", condition: "new", quantity: 6, unitPricePaise: 450000, hsnCode: "84123100" },
      { title: "SMC solenoid valve SY3120", rawPartNumber: "SY3120-5LZD-M5", brandText: "SMC", category: "Solenoid valves", condition: "new", quantity: 10, unitPricePaise: 280000, hsnCode: "84812000" },
      { title: "Hydraulic oil filter element", category: "Oil filters", condition: "new", quantity: 20, unitPricePaise: 45000, hsnCode: "84219990" },
      { title: "Surplus ball valve 1 inch SS", category: "Ball valves", condition: "new_old_stock", quantity: 8, unitPricePaise: 120000 },
    ],
  },
];

// ================================================================ main
async function hashPassword(pwd: string): Promise<string> {
  const { hashPassword: baHash } = await import("better-auth/crypto");
  return baHash(pwd);
}

// --with-demo (used by `prod:seed:demo`) opts production into the full demo dataset.
// The demo password then must come from SEED_DEMO_PASSWORD, since DEMO_PASSWORD is public in this repo.
const WITH_DEMO = process.argv.includes("--with-demo");
const REFERENCE_ONLY =
  process.argv.includes("--reference-only") || (process.env.NODE_ENV === "production" && !WITH_DEMO);
const SEED_PASSWORD = WITH_DEMO ? process.env.SEED_DEMO_PASSWORD : DEMO_PASSWORD;
if (WITH_DEMO && (!SEED_PASSWORD || SEED_PASSWORD.length < 8)) {
  console.error("--with-demo needs SEED_DEMO_PASSWORD (min 8 chars) so demo accounts don't use the public dev password.");
  process.exit(1);
}

async function main() {
  console.log("Seeding reference data...");

  // ---- areas
  for (const a of AREAS) {
    await db.insert(industrialArea).values({ ...a, slug: slugify(a.name), state: "Maharashtra", stateCode: "27" }).onConflictDoNothing();
  }

  // ---- categories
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

  // ---- brands
  const brandIds = new Map<string, string>();
  for (const b of BRANDS) {
    await db.insert(brand).values({ name: b, slug: slugify(b), isVerified: true }).onConflictDoNothing();
    const [row] = await db.select().from(brand).where(eq(brand.slug, slugify(b)));
    brandIds.set(b, row!.id);
  }

  // ---- catalog parts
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

  if (REFERENCE_ONLY) {
    console.log("Reference data only: skipped demo users, businesses, inventory and media.");
    await client.close();
    return;
  }

  // ---- industrial area ID for Hingna
  const [hingna] = await db.select().from(industrialArea).where(eq(industrialArea.slug, "midc-hingna"));

  // ================================================================ users
  console.log("Seeding user accounts...");
  const hashedPwd = await hashPassword(SEED_PASSWORD!);
  const userIds = new Map<string, string>();

  for (const u of SEED_USERS) {
    const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, u.email));
    if (existing) {
      userIds.set(u.email, existing.id);
      continue;
    }
    const id = Bun.randomUUIDv7();
    await db.insert(user).values({
      id,
      name: u.name,
      email: u.email,
      emailVerified: true,
      phone: u.phone,
      role: u.platformRole ?? "user",
      locale: "en",
    });
    await db.insert(account).values({
      id: Bun.randomUUIDv7(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: hashedPwd,
    });
    userIds.set(u.email, id);
  }
  console.log(`Seeded ${SEED_USERS.length} users (password: ${WITH_DEMO ? "$SEED_DEMO_PASSWORD" : DEMO_PASSWORD})`);

  // ================================================================ businesses
  console.log("Seeding businesses...");
  const orgIds = new Map<string, string>();

  for (const biz of SEED_BUSINESSES) {
    const ownerId = userIds.get(biz.owner)!;
    const slug = `${slugify(biz.displayName)}-${Bun.randomUUIDv7().slice(-6)}`;

    // Check if org already exists for this owner with this name
    const [existingOrg] = await db
      .select({ id: organization.id })
      .from(organization)
      .innerJoin(member, eq(member.organizationId, organization.id))
      .where(eq(member.userId, ownerId))
      .limit(1);
    if (existingOrg) {
      orgIds.set(biz.displayName, existingOrg.id);
      continue;
    }

    const orgId = Bun.randomUUIDv7();
    await db.insert(organization).values({
      id: orgId,
      name: biz.displayName,
      slug,
      createdAt: new Date(),
    });

    // Owner member
    await db.insert(member).values({
      id: Bun.randomUUIDv7(),
      organizationId: orgId,
      userId: ownerId,
      role: "owner",
      createdAt: new Date(),
    });

    // Additional members
    for (const m of biz.members ?? []) {
      const uid = userIds.get(m.email);
      if (!uid) continue;
      await db.insert(member).values({
        id: Bun.randomUUIDv7(),
        organizationId: orgId,
        userId: uid,
        role: m.role,
        createdAt: new Date(),
      });
    }

    // Business profile
    const gstin = makeGstin(biz.pan);
    await db.insert(businessProfile).values({
      organizationId: orgId,
      businessType: biz.type,
      legalName: biz.legalName,
      tradeName: biz.displayName,
      constitution: biz.constitution,
      gstin,
      pan: biz.pan,
      addressLine1: `Plot No. ${Math.floor(Math.random() * 200) + 1}, MIDC Hingna`,
      city: biz.city,
      district: "Nagpur",
      state: "Maharashtra",
      stateCode: "27",
      pincode: biz.pincode,
      lat: biz.lat,
      lng: biz.lng,
      industrialAreaId: hingna?.id,
      contactPhone: biz.phone,
      contactEmail: biz.email,
      offersPickup: true,
      offersDelivery: biz.type === "dealer" || biz.type === "distributor",
      deliveryRadiusKm: biz.type === "dealer" ? 25 : 15,
      acceptsRequests: biz.type !== "manufacturer",
      privateMode: biz.type === "manufacturer", // same default as onboarding
      verificationStatus: "verified",
      verifiedAt: new Date(),
      ratingAvg: String((3.5 + Math.random() * 1.5).toFixed(2)),
      ratingCount: Math.floor(Math.random() * 50) + 5,
      ordersCompleted: Math.floor(Math.random() * 100) + 10,
    });

    // Categories
    const catIdsForBiz = biz.categories.map((c) => catIds.get(c)).filter(Boolean) as string[];
    if (catIdsForBiz.length) {
      await db.insert(businessCategory).values(catIdsForBiz.map((categoryId) => ({ organizationId: orgId, categoryId }))).onConflictDoNothing();
    }

    // Brands
    const brandIdsForBiz = biz.brands.map((b) => brandIds.get(b)).filter(Boolean) as string[];
    if (brandIdsForBiz.length) {
      await db.insert(businessBrand).values(
        brandIdsForBiz.map((brandId) => ({
          organizationId: orgId,
          brandId,
          isAuthorisedDealer: biz.type === "dealer",
          authorisationVerified: biz.type === "dealer",
        })),
      ).onConflictDoNothing();
    }

    orgIds.set(biz.displayName, orgId);
  }
  console.log(`Seeded ${SEED_BUSINESSES.length} businesses`);

  // ================================================================ inventory
  console.log("Seeding inventory...");
  let invCount = 0;

  for (const inv of SEED_INVENTORY) {
    const orgId = orgIds.get(inv.business);
    if (!orgId) { console.warn(`Skipping inventory for unknown business: ${inv.business}`); continue; }

    // Get owner user ID for createdByUserId
    const [ownerMember] = await db
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.organizationId, orgId))
      .limit(1);
    if (!ownerMember) continue;

    const [hasStock] = await db.select({ id: inventoryItem.id }).from(inventoryItem).where(eq(inventoryItem.organizationId, orgId)).limit(1);
    if (hasStock) continue;

    for (const item of inv.items) {
      const catId = catIds.get(item.category);
      const bId = item.brandText ? brandIds.get(item.brandText) : undefined;
      const npn = normalizePartNumber(item.rawPartNumber);

      await db.insert(inventoryItem).values({
        organizationId: orgId,
        title: item.title,
        rawPartNumber: item.rawPartNumber ?? null,
        normalizedPartNumber: npn,
        brandId: bId ?? null,
        brandText: item.brandText ?? null,
        categoryId: catId ?? null,
        condition: item.condition,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise ?? null,
        gstRatePercent: "18",
        hsnCode: item.hsnCode ?? null,
        status: "active",
        source: "manual",
        createdByUserId: ownerMember.userId,
        lastConfirmedAt: new Date(),
      }).onConflictDoNothing();
      invCount++;
    }
  }
  console.log(`Seeded ${invCount} inventory items`);

  // ---- link listings to catalog parts by part number or known alias
  const linked = await db.execute(sql`
    update inventory_item i set part_id = coalesce(
      (select p.id from part p where p.normalized_part_number = i.normalized_part_number limit 1),
      (select a.part_id from part_alias a where a.normalized_alias = i.normalized_part_number limit 1)
    )
    where i.part_id is null and i.normalized_part_number is not null
      and (exists (select 1 from part p where p.normalized_part_number = i.normalized_part_number)
        or exists (select 1 from part_alias a where a.normalized_alias = i.normalized_part_number))
    returning i.id`);
  console.log(`Linked ${linked.length} listings to catalog parts`);

  // ================================================================ media for inventory
  // Real factory/parts photos per category (./seed-images.ts). Existing seed
  // placeholders (placehold.co) are updated in place; real uploads are kept.
  console.log("Seeding inventory media...");
  let mediaInserted = 0;
  let mediaUpdated = 0;

  const allItems = await db
    .select({ id: inventoryItem.id, title: inventoryItem.title, organizationId: inventoryItem.organizationId, category: partCategory.name })
    .from(inventoryItem)
    .leftJoin(partCategory, eq(inventoryItem.categoryId, partCategory.id))
    .orderBy(inventoryItem.id);

  const poolCursor = new Map<string, number>();
  for (const item of allItems) {
    const pool = item.category ? SEED_IMAGES[item.category] : undefined;
    if (!pool?.length) continue;
    const seen = poolCursor.get(item.category!) ?? 0;
    poolCursor.set(item.category!, seen + 1);
    const image = pool[seen % pool.length]!;
    const fileId = `seed-${item.id}`;
    const filePath = `/seed/${fileId}.jpg`;

    const [existing] = await db
      .select({ mediaId: inventoryMedia.mediaId, url: mediaAsset.url, filePath: mediaAsset.filePath })
      .from(inventoryMedia)
      .innerJoin(mediaAsset, eq(inventoryMedia.mediaId, mediaAsset.id))
      .where(eq(inventoryMedia.inventoryItemId, item.id))
      .limit(1);

    if (existing) {
      const isSeedPlaceholder = existing.url.includes("placehold.co") || existing.filePath.startsWith("/seed/");
      if (!isSeedPlaceholder || existing.url === image.url) continue;
      await db
        .update(mediaAsset)
        .set({ url: image.url, filePath, mimeType: "image/jpeg", width: image.width, height: image.height })
        .where(eq(mediaAsset.id, existing.mediaId));
      mediaUpdated++;
      continue;
    }

    // Get owner for this org
    const [ownerMember] = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, item.organizationId)).limit(1);
    if (!ownerMember) continue;

    const mediaId = Bun.randomUUIDv7();
    await db.insert(mediaAsset).values({
      id: mediaId,
      ownerUserId: ownerMember.userId,
      organizationId: item.organizationId,
      provider: "external",
      providerFileId: fileId,
      filePath,
      url: image.url,
      mimeType: "image/jpeg",
      sizeBytes: 0,
      width: image.width,
      height: image.height,
      purpose: "part_image",
      isPrivate: false,
    });

    await db.insert(inventoryMedia).values({
      inventoryItemId: item.id,
      mediaId,
      sortOrder: 0,
    });
    mediaInserted++;
  }
  console.log(`Seeded ${mediaInserted} media assets, updated ${mediaUpdated} placeholders`);

  // ================================================================ trending searches
  const [logRow] = await db.select({ n: sql<number>`count(*)::int` }).from(searchLog);
  if (!logRow?.n) {
    const TRENDING: [string, number][] = [
      ["6205", 24], ["bearing", 19], ["contactor", 15], ["proximity sensor", 12], ["v-belt", 10],
      ["vfd", 8], ["pneumatic cylinder", 7], ["solenoid valve", 6], ["oil seal", 5], ["plc", 4],
    ];
    const rows = TRENDING.flatMap(([query, times]) =>
      Array.from({ length: times }, (_, i) => ({ query, resultCount: 3, createdAt: new Date(Date.now() - (i % 10) * 86_400_000) })),
    );
    await db.insert(searchLog).values(rows);
    console.log(`Seeded ${rows.length} search log entries`);
  }

  // ================================================================ summary
  console.log("\n=== SEED COMPLETE ===");
  console.log(`\nDemo accounts (all use password: ${WITH_DEMO ? "$SEED_DEMO_PASSWORD" : DEMO_PASSWORD}):\n`);
  console.log("FACTORIES:");
  console.log("  rajesh@hingnaworks.test  — Owner, Hingna Engineering Works");
  console.log("  priya@hingnaworks.test   — Procurement officer");
  console.log("  vinod@hingnaworks.test   — Maintenance engineer");
  console.log("  ganesh@hingnaworks.test  — Store keeper");
  console.log("  meena@hingnaworks.test   — Viewer (accountant)");
  console.log("  suresh@precisionmfg.test — Owner, Precision Manufacturing");
  console.log("  nitin@autocomp.test      — Owner, AutoComp Industries");
  console.log("\nDEALERS/DISTRIBUTORS:");
  console.log("  amit@nagpurbearings.test    — Owner, Nagpur Bearings");
  console.log("  santosh@nagpurbearings.test — Sales, Nagpur Bearings");
  console.log("  rahul@industrialsupply.test — Owner, Central Industrial Supply");
  console.log("\nREPAIR SHOP:");
  console.log("  manoj@motorrepair.test — Owner, Manoj Motor Repair");
  console.log("\nPLATFORM STAFF:");
  console.log("  anita@sparesetu.test — Admin");
  console.log("  deepak@sparesetu.test — Verifier");

  await client.close();
}

await main();
