/**
 * Inventory (supply side). Built for imperfect data: only a title is required;
 * part number, brand, price and catalog link are all optional. Stock freshness is
 * tracked so stale listings rank lower instead of wasting a buyer's time.
 */
import { Elysia, t } from "elysia";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { brand, importJob, inventoryItem, inventoryMedia, mediaAsset, order, part } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { normalizePartNumber, slugify, toTsQuery } from "../lib/parts";
import { parseCsv } from "../lib/csv";
import { findStock } from "../lib/matching";
import { getStockRecommendations } from "../lib/recommendations";
import { audit } from "../lib/audit";
import { badRequest, conflict, notFound, unprocessable } from "../lib/errors";
import { Condition, GstRate, Id, Pagination, Paise, ShortText, Unit, page, oneOf } from "./_shared";

const ItemFields = {
  title: ShortText(200),
  partId: t.Optional(Id),
  rawPartNumber: t.Optional(t.String({ maxLength: 80 })),
  brandId: t.Optional(Id),
  brandText: t.Optional(t.String({ maxLength: 80 })),
  categoryId: t.Optional(Id),
  description: t.Optional(t.String({ maxLength: 2000 })),
  condition: t.Optional(Condition),
  quantity: t.Integer({ minimum: 0, maximum: 1_000_000 }),
  unit: t.Optional(Unit),
  unitPricePaise: t.Optional(t.Nullable(Paise)),
  gstRatePercent: t.Optional(GstRate),
  hsnCode: t.Optional(t.String({ pattern: "^[0-9]{4,8}$" })),
  minOrderQuantity: t.Optional(t.Integer({ minimum: 1, maximum: 100000 })),
  storeLocation: t.Optional(t.String({ maxLength: 60 })),
  status: t.Optional(oneOf(["active", "paused", "out_of_stock", "archived"])),
  source: t.Optional(oneOf(["manual", "photo", "voice"])),
  mediaIds: t.Optional(t.Array(Id, { maxItems: 8 })),
};

async function attachMedia(itemId: string, orgId: string, mediaIds: string[] | undefined) {
  if (mediaIds === undefined) return;
  const uniq = [...new Set(mediaIds)];
  if (uniq.length) {
    const ok = await db
      .select({ id: mediaAsset.id })
      .from(mediaAsset)
      .where(and(inArray(mediaAsset.id, uniq), eq(mediaAsset.organizationId, orgId), eq(mediaAsset.purpose, "part_image")));
    if (ok.length !== uniq.length) throw unprocessable("One or more images are invalid", { field: "mediaIds" });
  }
  await db.delete(inventoryMedia).where(eq(inventoryMedia.inventoryItemId, itemId));
  if (uniq.length) await db.insert(inventoryMedia).values(uniq.map((mediaId, i) => ({ inventoryItemId: itemId, mediaId, sortOrder: i })));
}

/** Fill derived fields: normalised PN, catalog defaults. */
async function derive(b: Record<string, any>) {
  const out: Record<string, any> = { ...b };
  delete out.mediaIds;
  if (b.rawPartNumber !== undefined) out.normalizedPartNumber = normalizePartNumber(b.rawPartNumber);
  if (b.gstRatePercent !== undefined) out.gstRatePercent = String(b.gstRatePercent);
  if (b.partId) {
    const [p] = await db.select().from(part).where(eq(part.id, b.partId));
    if (!p) throw unprocessable("Unknown catalog part", { field: "partId" });
    out.rawPartNumber ??= p.partNumber;
    out.normalizedPartNumber ??= p.normalizedPartNumber;
    out.brandId ??= p.brandId;
    out.categoryId ??= p.categoryId;
    out.hsnCode ??= p.hsnCode;
  }
  if (b.quantity === 0 && !b.status) out.status = "out_of_stock";
  return out;
}

async function loadOwn(id: string, orgId: string) {
  const [it] = await db.select().from(inventoryItem).where(and(eq(inventoryItem.id, id), eq(inventoryItem.organizationId, orgId)));
  if (!it) throw notFound("Inventory item");
  return it;
}

function strip<T extends { searchVector?: unknown }>(r: T) {
  const { searchVector, ...rest } = r;
  return rest;
}

// ------------------------------------------------------------------ CSV import
const HEADER_MAP: Record<string, string> = {
  "part no": "pn", "part number": "pn", "part_no": "pn", partno: "pn", pn: "pn", "item code": "pn", code: "pn", "model": "pn", "model no": "pn",
  description: "title", item: "title", name: "title", "item name": "title", title: "title", particulars: "title", "part name": "title",
  qty: "qty", quantity: "qty", stock: "qty", "qty in hand": "qty", balance: "qty", "closing stock": "qty",
  brand: "brand", make: "brand", manufacturer: "brand", company: "brand",
  price: "price", rate: "price", "unit price": "price", mrp: "price", "selling price": "price",
  condition: "condition", status: "condition",
  unit: "unit", uom: "unit", units: "unit",
  hsn: "hsn", "hsn code": "hsn", "hsn/sac": "hsn",
  gst: "gst", "gst %": "gst", "gst rate": "gst", "tax %": "gst",
  location: "loc", bin: "loc", rack: "loc",
};
const CONDITION_WORDS: Record<string, "new" | "new_old_stock" | "refurbished" | "used_working" | "for_repair"> = {
  new: "new", fresh: "new", sealed: "new", nos: "new_old_stock", surplus: "new_old_stock", unused: "new_old_stock",
  refurbished: "refurbished", refurb: "refurbished", reconditioned: "refurbished", used: "used_working", "used working": "used_working",
  "second hand": "used_working", repair: "for_repair", faulty: "for_repair", scrap: "for_repair",
};
const UNIT_WORDS: Record<string, string> = { pc: "piece", pcs: "piece", nos: "piece", no: "piece", piece: "piece", pieces: "piece", ea: "piece", set: "set", sets: "set", pair: "pair", pr: "pair", m: "metre", mtr: "metre", metre: "metre", meter: "metre", kg: "kg", kgs: "kg", l: "litre", ltr: "litre", litre: "litre", box: "box", roll: "roll" };

export function mapImportRow(header: string[], cells: string[]) {
  const get = (k: string) => {
    const i = header.findIndex((h) => HEADER_MAP[h] === k);
    return i >= 0 ? cells[i]?.trim() ?? "" : "";
  };
  const pn = get("pn");
  const title = get("title") || pn;
  if (!title) return { error: "Missing description / part number" } as const;
  const qtyCell = get("qty");
  const qtyRaw = qtyCell.replace(/[^0-9.]/g, "");
  if (qtyCell && !qtyRaw) return { error: "Invalid quantity" } as const;
  const qty = qtyRaw ? Math.floor(Number(qtyRaw)) : 1;
  if (!Number.isFinite(qty) || qty < 0 || qty > 1_000_000) return { error: "Invalid quantity" } as const;
  const priceRaw = get("price").replace(/[₹,\s]|rs\.?/gi, "");
  const price = priceRaw ? Math.round(Number(priceRaw) * 100) : null;
  if (price !== null && (!Number.isFinite(price) || price < 0)) return { error: "Invalid price" } as const;
  const gstRaw = Number(get("gst").replace(/[^0-9.]/g, ""));
  const gst = [0, 0.25, 3, 5, 12, 18, 28].includes(gstRaw) ? gstRaw : 18;
  const hsn = get("hsn").replace(/[^0-9]/g, "");
  return {
    row: {
      title: title.slice(0, 200),
      rawPartNumber: pn ? pn.slice(0, 80) : null,
      normalizedPartNumber: normalizePartNumber(pn),
      brandText: get("brand").slice(0, 80) || null,
      condition: CONDITION_WORDS[get("condition").toLowerCase()] ?? "new",
      quantity: qty,
      unit: (UNIT_WORDS[get("unit").toLowerCase().replace(/\./g, "")] ?? "piece") as any,
      unitPricePaise: price,
      gstRatePercent: String(gst),
      hsnCode: hsn.length >= 4 && hsn.length <= 8 ? hsn : null,
      storeLocation: get("loc").slice(0, 60) || null,
      status: (qty === 0 ? "out_of_stock" : "active") as "active" | "out_of_stock",
    },
  } as const;
}

async function runImport(jobId: string, orgId: string, userId: string, csvText: string) {
  const rows = parseCsv(csvText);
  const header = (rows.shift() ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (!header.some((h) => HEADER_MAP[h] === "title" || HEADER_MAP[h] === "pn")) {
    await db.update(importJob).set({ status: "failed", errors: [{ row: 1, message: "Could not find a description or part number column" }], completedAt: new Date() }).where(eq(importJob.id, jobId));
    return;
  }
  const errors: { row: number; message: string }[] = [];
  let created = 0;
  let updated = 0;
  // Resolve brand text -> brand id once per distinct brand.
  const brandCache = new Map<string, string | null>();
  const brandId = async (txt: string | null) => {
    if (!txt) return null;
    const slug = slugify(txt);
    if (!brandCache.has(slug)) {
      const [b] = await db.select({ id: brand.id }).from(brand).where(eq(brand.slug, slug));
      brandCache.set(slug, b?.id ?? null);
    }
    return brandCache.get(slug)!;
  };

  for (let i = 0; i < rows.length; i++) {
    const mapped = mapImportRow(header, rows[i]!);
    if ("error" in mapped) {
      if (errors.length < 500) errors.push({ row: i + 2, message: mapped.error! });
      continue;
    }
    const r = mapped.row;
    try {
      const bId = await brandId(r.brandText);
      // Upsert key: same business + same normalised part number (or title if no PN) + condition.
      const [existing] = await db
        .select({ id: inventoryItem.id })
        .from(inventoryItem)
        .where(
          and(
            eq(inventoryItem.organizationId, orgId),
            eq(inventoryItem.condition, r.condition),
            r.normalizedPartNumber ? eq(inventoryItem.normalizedPartNumber, r.normalizedPartNumber) : eq(inventoryItem.title, r.title),
            sql`${inventoryItem.status} <> 'archived'`,
          ),
        )
        .limit(1);
      if (existing) {
        await db
          .update(inventoryItem)
          .set({ ...r, brandId: bId, lastConfirmedAt: new Date(), importJobId: jobId, quantity: sql`greatest(${r.quantity}, ${inventoryItem.reservedQuantity})` as any })
          .where(eq(inventoryItem.id, existing.id));
        updated++;
      } else {
        await db.insert(inventoryItem).values({ ...r, brandId: bId, organizationId: orgId, source: "csv_import", importJobId: jobId, createdByUserId: userId });
        created++;
      }
    } catch (e) {
      if (errors.length < 500) errors.push({ row: i + 2, message: "Could not save row" });
    }
  }
  await db
    .update(importJob)
    .set({ status: "completed", totalRows: rows.length, createdRows: created, updatedRows: updated, failedRows: rows.length - created - updated, errors, completedAt: new Date() })
    .where(eq(importJob.id, jobId));
}

export const inventoryModule = new Elysia({ prefix: "/v1/inventory", tags: ["Inventory"] })
  .use(http)
  .use(context)
  .get(
    "/",
    async ({ query, biz }) => {
      const limit = query.limit ?? 20;
      const tsq = query.q ? toTsQuery(query.q) : null;
      const n = query.q ? normalizePartNumber(query.q) : null;
      const rows = await db
        .select()
        .from(inventoryItem)
        .where(
          and(
            eq(inventoryItem.organizationId, biz.id),
            query.status ? eq(inventoryItem.status, query.status) : sql`${inventoryItem.status} <> 'archived'`,
            query.stale ? lt(inventoryItem.lastConfirmedAt, new Date(Date.now() - 30 * 864e5)) : undefined,
            query.q ? sql`(${tsq ? sql`${inventoryItem.searchVector} @@ to_tsquery('simple', ${tsq}) or` : sql``} ${n ? sql`${inventoryItem.normalizedPartNumber} like ${n + "%"} or` : sql``} ${inventoryItem.title} ilike ${"%" + query.q.replace(/[%_]/g, "") + "%"})` : undefined,
            query.cursor ? lt(inventoryItem.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(inventoryItem.id))
        .limit(limit + 1);
      return page(rows.map(strip), limit);
    },
    {
      business: { can: { inventory: ["read"] } },
      query: t.Object({
        ...Pagination.properties,
        q: t.Optional(t.String({ maxLength: 80 })),
        status: t.Optional(oneOf(["active", "paused", "out_of_stock", "archived"])),
        stale: t.Optional(t.BooleanString()),
      }),
    },
  )
  .post(
    "/",
    async ({ body, biz, user, set }) => {
      const values = await derive(body);
      const [it] = await db
        .insert(inventoryItem)
        .values({ ...(values as typeof inventoryItem.$inferInsert), organizationId: biz.id, createdByUserId: user.id })
        .returning();
      await attachMedia(it!.id, biz.id, body.mediaIds);
      set.status = 201;
      return strip(it!);
    },
    { business: { can: { inventory: ["create"] } }, rateLimit: { max: 120, windowSec: 600, scope: "inv.create" }, body: t.Object(ItemFields) },
  )
  /** Seller-side search across all verified stock nearby (for buyers browsing without a formal request). */
  .get(
    "/search",
    async ({ query, biz }) => {
      return findStock({
        text: query.q,
        partNumber: query.partNumber,
        partId: query.partId,
        lat: query.lat ?? biz.profile.lat,
        lng: query.lng ?? biz.profile.lng,
        radiusKm: query.radiusKm ?? 25,
        conditions: query.condition ? [query.condition] : undefined,
        minQuantity: query.quantity,
        excludeOrgId: biz.id,
        limit: 40,
      });
    },
    {
      business: true,
      rateLimit: { max: 60, windowSec: 60, scope: "inv.search" },
      query: t.Object({
        q: t.String({ minLength: 2, maxLength: 120 }),
        partNumber: t.Optional(t.String({ maxLength: 80 })),
        partId: t.Optional(Id),
        lat: t.Optional(t.Numeric({ minimum: 6, maximum: 38 })),
        lng: t.Optional(t.Numeric({ minimum: 68, maximum: 98 })),
        radiusKm: t.Optional(t.Numeric({ minimum: 1, maximum: 300 })),
        condition: t.Optional(Condition),
        quantity: t.Optional(t.Numeric({ minimum: 1 })),
      }),
    },
  )
  .get(
    "/imports/:id",
    async ({ params, biz }) => {
      const [j] = await db.select().from(importJob).where(and(eq(importJob.id, params.id), eq(importJob.organizationId, biz.id)));
      if (!j) throw notFound("Import");
      return j;
    },
    { business: { can: { inventory: ["import"] } }, params: t.Object({ id: Id }) },
  )
  /**
   * Spreadsheet import. Accepts CSV text (export from Excel / Tally / Google Sheets).
   * Column names are matched loosely ("Part No", "Qty", "Make", "Rate"…). Large files run in background.
   */
  .post(
    "/import",
    async ({ body, biz, user, set }) => {
      if (body.csv.length > 5_000_000) throw badRequest("File too large (max 5 MB)");
      const lines = body.csv.split(/\r?\n/).length;
      if (lines > 20_001) throw badRequest("Max 20,000 rows per import");
      const [running] = await db.select({ id: importJob.id }).from(importJob).where(and(eq(importJob.organizationId, biz.id), eq(importJob.status, "processing")));
      if (running) throw conflict("Another import is still running", { importId: running.id });
      const [job] = await db.insert(importJob).values({ organizationId: biz.id, createdByUserId: user.id, filename: body.filename, status: "processing" }).returning();
      const work = runImport(job!.id, biz.id, user.id, body.csv).catch(async () => {
        await db.update(importJob).set({ status: "failed", completedAt: new Date() }).where(eq(importJob.id, job!.id));
      });
      if (lines <= 300) await work; // small sheets: answer synchronously
      await audit({ actorUserId: user.id, organizationId: biz.id, action: "inventory.import", entityType: "import_job", entityId: job!.id, meta: { lines } });
      const [fresh] = await db.select().from(importJob).where(eq(importJob.id, job!.id));
      set.status = 202;
      return fresh;
    },
    {
      business: { can: { inventory: ["import"] } },
      rateLimit: { max: 10, windowSec: 3600, scope: "inv.import" },
      body: t.Object({ filename: ShortText(120), csv: t.String({ minLength: 3, maxLength: 5_000_000 }) }),
    },
  )
  /** "Yes, all of this is still on my shelf" — one tap to refresh freshness for many items. */
  .post(
    "/confirm",
    async ({ body, biz }) => {
      const r = await db
        .update(inventoryItem)
        .set({ lastConfirmedAt: new Date() })
        .where(and(eq(inventoryItem.organizationId, biz.id), body.ids ? inArray(inventoryItem.id, body.ids) : eq(inventoryItem.status, "active")))
        .returning({ id: inventoryItem.id });
      return { confirmed: r.length };
    },
    { business: { can: { inventory: ["update"] } }, body: t.Object({ ids: t.Optional(t.Array(Id, { maxItems: 1000 })) }) },
  )
  /**
   * Stock recommendations: what this business should keep on the shelf, scored from
   * nearby requests (90 days), its own sales (180 days) and current stock gaps.
   */
  .get(
    "/recommendations",
    async ({ query, biz }) =>
      getStockRecommendations(
        biz.id,
        { lat: biz.profile.lat, lng: biz.profile.lng, deliveryRadiusKm: biz.profile.deliveryRadiusKm },
        { limit: query.limit },
      ),
    {
      business: { can: { inventory: ["read"] } },
      rateLimit: { max: 60, windowSec: 60, scope: "inv.recommendations" },
      query: t.Object({ limit: t.Optional(t.Numeric({ minimum: 1, maximum: 30, default: 10 })) }),
    },
  )
  .get(
    "/:id",
    async ({ params, biz }) => {
      const it = await loadOwn(params.id, biz.id);
      const media = await db
        .select({ id: mediaAsset.id, url: mediaAsset.url })
        .from(inventoryMedia)
        .innerJoin(mediaAsset, eq(mediaAsset.id, inventoryMedia.mediaId))
        .where(eq(inventoryMedia.inventoryItemId, it.id))
        .orderBy(inventoryMedia.sortOrder);
      return { ...strip(it), media };
    },
    { business: { can: { inventory: ["read"] } }, params: t.Object({ id: Id }) },
  )
  .patch(
    "/:id",
    async ({ params, body, biz }) => {
      const it = await loadOwn(params.id, biz.id);
      if (body.quantity !== undefined && body.quantity < it.reservedQuantity) {
        throw unprocessable(`${it.reservedQuantity} units are reserved by open orders; quantity can't go below that`);
      }
      const values = await derive(body);
      const [u] = await db
        .update(inventoryItem)
        .set({ ...values, lastConfirmedAt: new Date() })
        .where(eq(inventoryItem.id, it.id))
        .returning();
      await attachMedia(it.id, biz.id, body.mediaIds);
      return strip(u!);
    },
    { business: { can: { inventory: ["update"] } }, params: t.Object({ id: Id }), body: t.Partial(t.Object(ItemFields)) },
  )
  .delete(
    "/:id",
    async ({ params, biz }) => {
      const it = await loadOwn(params.id, biz.id);
      if (it.reservedQuantity > 0) throw conflict("This item has open orders");
      const [used] = await db.select({ id: order.id }).from(order).where(eq(order.inventoryItemId, it.id)).limit(1);
      // Items with order history are archived (kept for the legal trail), others deleted.
      if (used) await db.update(inventoryItem).set({ status: "archived" }).where(eq(inventoryItem.id, it.id));
      else await db.delete(inventoryItem).where(eq(inventoryItem.id, it.id));
      return { ok: true, archived: !!used };
    },
    { business: { can: { inventory: ["delete"] } }, params: t.Object({ id: Id }) },
  );

