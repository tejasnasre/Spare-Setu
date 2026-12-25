/**
 * Spare Setu domain schema.
 *
 * Who this is for: small and medium factories (buyers), dealers, distributors
 * and repair shops (sellers) in Indian industrial areas (MIDC, MIHAN…).
 * Design principles:
 *  - Messy data is the norm: listings and requests work with free text and raw part numbers;
 *    linking to the curated catalog (`part`) is optional and can happen later.
 *  - Money is stored as integer paise (bigint). Never floats.
 *  - Legal traceability: GSTIN/PAN/Udyam on businesses, snapshots of parties + part on every order,
 *    immutable order event log, audit log, and recorded acceptance of terms.
 *  - Speed: geo bounding-box indexes, trigram + full-text indexes for fuzzy part search.
 *  - Every business is a Better Auth organization; `business_profile` is 1:1 with it.
 */
import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  doublePrecision,
  numeric,
  jsonb,
  real,
  smallint,
  index,
  uniqueIndex,
  primaryKey,
  check,
  customType,
  vector,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

const id = () => text().primaryKey().$defaultFn(() => Bun.randomUUIDv7());
const createdAt = () => timestamp({ withTimezone: true }).defaultNow().notNull();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull();
const money = () => bigint({ mode: "number" });

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

// ---------------------------------------------------------------- enums
export const businessType = pgEnum("business_type", ["manufacturer", "dealer", "distributor", "repair_shop", "oem_service_center"]);
export const businessConstitution = pgEnum("business_constitution", [
  "proprietorship",
  "partnership",
  "llp",
  "private_limited",
  "public_limited",
  "huf",
  "cooperative",
  "other",
]);
export const verificationStatus = pgEnum("verification_status", ["unverified", "pending", "verified", "rejected", "suspended"]);
export const documentType = pgEnum("document_type", [
  "gst_certificate",
  "udyam_certificate",
  "pan_card",
  "shop_establishment",
  "factory_license",
  "cancelled_cheque",
  "other",
]);
export const documentStatus = pgEnum("document_status", ["pending", "accepted", "rejected"]);
export const mediaPurpose = pgEnum("media_purpose", [
  "part_image",
  "request_image",
  "request_audio",
  "verification_doc",
  "business_logo",
  "avatar",
  "invoice",
  "import_file",
  "message_attachment",
  "dispute_evidence",
]);
export const partCondition = pgEnum("part_condition", ["new", "new_old_stock", "refurbished", "used_working", "for_repair"]);
export const stockUnit = pgEnum("stock_unit", ["piece", "set", "pair", "metre", "kg", "litre", "box", "roll"]);
export const inventoryStatus = pgEnum("inventory_status", ["active", "paused", "out_of_stock", "archived"]);
export const inventorySource = pgEnum("inventory_source", ["manual", "csv_import", "photo", "voice"]);
export const aliasKind = pgEnum("alias_kind", ["local_name", "cross_reference", "superseded_by", "oem_number"]);
export const importStatus = pgEnum("import_status", ["pending", "processing", "completed", "failed"]);
export const requestUrgency = pgEnum("request_urgency", ["line_down", "urgent", "planned"]);
export const requestStatus = pgEnum("request_status", ["open", "quoted", "ordered", "fulfilled", "cancelled", "expired"]);
export const deliveryPreference = pgEnum("delivery_preference", ["pickup", "delivery", "either"]);
export const matchReason = pgEnum("match_reason", ["stock_match", "catalog_match", "category_dealer", "nearby_supplier"]);
export const fulfilmentMode = pgEnum("fulfilment_mode", ["pickup", "seller_delivery", "third_party_courier"]);
export const quoteStatus = pgEnum("quote_status", ["submitted", "accepted", "rejected", "withdrawn", "expired"]);
export const orderStatus = pgEnum("order_status", [
  "placed",
  "confirmed",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "completed",
  "cancelled",
  "disputed",
]);
export const deliveryStatus = pgEnum("delivery_status", ["booked", "picked_up", "in_transit", "delivered", "cancelled"]);
export const paymentTerms = pgEnum("payment_terms", ["advance", "cash_on_delivery", "upi_on_delivery", "credit_7", "credit_15", "credit_30"]);
export const paymentStatus = pgEnum("payment_status", ["unpaid", "partially_paid", "paid"]);
export const paymentRecordStatus = pgEnum("payment_record_status", ["created", "paid", "failed"]);
export const disputeReason = pgEnum("dispute_reason", ["wrong_part", "damaged", "not_delivered", "counterfeit", "quantity_mismatch", "price_mismatch", "other"]);
export const disputeStatus = pgEnum("dispute_status", ["open", "under_review", "resolved", "rejected"]);
export const legalDocument = pgEnum("legal_document", ["terms_of_service", "privacy_policy", "seller_agreement"]);
export const reportStatus = pgEnum("report_status", ["open", "actioned", "dismissed"]);

// ---------------------------------------------------------------- geography
/** Launch geography. The platform opens one industrial area at a time. */
export const industrialArea = pgTable("industrial_area", {
  id: id(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  authority: text().notNull(), // e.g. MIDC, MADC (MIHAN), SEZ
  city: text().notNull(),
  district: text().notNull(),
  state: text().notNull(),
  /** GST state code (Maharashtra = 27). */
  stateCode: text().notNull(),
  centerLat: doublePrecision().notNull(),
  centerLng: doublePrecision().notNull(),
  radiusKm: real().notNull().default(10),
  isLive: boolean().notNull().default(false),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------- media
/** Every uploaded file (ImageKit). Rows are created only after the server verified the file exists. */
export const mediaAsset = pgTable(
  "media_asset",
  {
    id: id(),
    ownerUserId: text().references(() => user.id, { onDelete: "set null" }),
    organizationId: text().references(() => organization.id, { onDelete: "cascade" }),
    provider: text().notNull().default("imagekit"),
    providerFileId: text().notNull().unique(),
    filePath: text().notNull(),
    url: text().notNull(),
    mimeType: text(),
    sizeBytes: integer(),
    width: integer(),
    height: integer(),
    purpose: mediaPurpose().notNull(),
    /** Private files (KYB docs, invoices) are only served via signed URLs. */
    isPrivate: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.organizationId), index().on(t.ownerUserId)],
);

// ---------------------------------------------------------------- catalog
export const partCategory = pgTable(
  "part_category",
  {
    id: id(),
    parentId: text().references((): any => partCategory.id, { onDelete: "set null" }),
    name: text().notNull(),
    slug: text().notNull().unique(),
    /** Most common HSN chapter for this category, a hint for GST on invoices. */
    hsnHint: text(),
    sortOrder: integer().notNull().default(0),
  },
  (t) => [index().on(t.parentId)],
);

export const brand = pgTable(
  "brand",
  {
    id: id(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    country: text(),
    website: text(),
    isVerified: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("brand_name_trgm").using("gin", t.name.op("gin_trgm_ops"))],
);

/** Curated canonical parts. Optional link target for listings and requests. */
export const part = pgTable(
  "part",
  {
    id: id(),
    categoryId: text().references(() => partCategory.id, { onDelete: "set null" }),
    brandId: text().references(() => brand.id, { onDelete: "set null" }),
    partNumber: text().notNull(),
    /** Uppercase alphanumerics only: "6205-2RS/C3" -> "62052RSC3". */
    normalizedPartNumber: text().notNull(),
    name: text().notNull(),
    description: text(),
    /** Free-form technical specs: { boreMm: 25, odMm: 52, ... }. */
    specs: jsonb().$type<Record<string, string | number | boolean>>().notNull().default({}),
    hsnCode: text(),
    defaultUnit: stockUnit().notNull().default("piece"),
    isVerified: boolean().notNull().default(false),
    createdByUserId: text().references(() => user.id, { onDelete: "set null" }),
    searchVector: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(part_number,'') || ' ' || coalesce(normalized_part_number,'') || ' ' || coalesce(description,''))`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.brandId, t.normalizedPartNumber),
    index("part_pn_trgm").using("gin", t.normalizedPartNumber.op("gin_trgm_ops")),
    index("part_search").using("gin", t.searchVector),
    index().on(t.categoryId),
  ],
);

/** Other names for the same part: shop-floor names, cross-brand equivalents, superseded numbers. */
export const partAlias = pgTable(
  "part_alias",
  {
    id: id(),
    partId: text().notNull().references(() => part.id, { onDelete: "cascade" }),
    alias: text().notNull(),
    normalizedAlias: text().notNull(),
    kind: aliasKind().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.partId, t.normalizedAlias),
    index("part_alias_trgm").using("gin", t.normalizedAlias.op("gin_trgm_ops")),
  ],
);

// ---------------------------------------------------------------- business (KYB)
export const businessProfile = pgTable(
  "business_profile",
  {
    organizationId: text().primaryKey().references(() => organization.id, { onDelete: "cascade" }),
    businessType: businessType().notNull(),
    legalName: text().notNull(),
    tradeName: text(),
    constitution: businessConstitution().notNull(),
    /** GSTIN (15 chars, checksum validated). Optional: small unregistered shops can still join but are badged. */
    gstin: text().unique(),
    pan: text(),
    udyamNumber: text().unique(),
    addressLine1: text().notNull(),
    addressLine2: text(),
    landmark: text(),
    city: text().notNull(),
    district: text().notNull(),
    state: text().notNull(),
    stateCode: text().notNull(),
    pincode: text().notNull(),
    lat: doublePrecision().notNull(),
    lng: doublePrecision().notNull(),
    industrialAreaId: text().references(() => industrialArea.id, { onDelete: "set null" }),
    contactPhone: text().notNull(),
    contactEmail: text().notNull(),
    website: text(),
    description: text(),
    /** { mon: ["09:00","18:00"], ... , sun: null } */
    operatingHours: jsonb().$type<Record<string, [string, string] | null>>(),
    offersPickup: boolean().notNull().default(true),
    offersDelivery: boolean().notNull().default(false),
    deliveryRadiusKm: real().notNull().default(15),
    /** Will this business receive broadcast requests for categories it deals in? */
    acceptsRequests: boolean().notNull().default(true),
    /**
     * Private mode (docs/private-mode.md): stock is never listed, only matched silently, and the name
     * stays hidden until a deal is agreed. On by default for factories, whose neighbours are rivals.
     */
    privateMode: boolean().notNull().default(false),
    defaultPaymentTerms: paymentTerms().notNull().default("cash_on_delivery"),
    verificationStatus: verificationStatus().notNull().default("unverified"),
    verificationSubmittedAt: timestamp({ withTimezone: true }),
    verifiedAt: timestamp({ withTimezone: true }),
    verifiedByUserId: text().references(() => user.id, { onDelete: "set null" }),
    verificationNote: text(),
    // Reputation (denormalised, recomputed on review / order completion)
    ratingAvg: numeric({ precision: 3, scale: 2 }).notNull().default("0"),
    ratingCount: integer().notNull().default(0),
    ordersCompleted: integer().notNull().default(0),
    ordersCancelledBySelf: integer().notNull().default(0),
    /** Median minutes from request broadcast to quote, last 90 days. */
    medianResponseMinutes: integer(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.lat, t.lng),
    index().on(t.industrialAreaId),
    index().on(t.verificationStatus),
    check("pincode_format", sql`${t.pincode} ~ '^[1-9][0-9]{5}$'`),
    check("lat_range", sql`${t.lat} between -90 and 90`),
    check("lng_range", sql`${t.lng} between -180 and 180`),
  ],
);

/** Categories a supplier deals in. Lets us route requests even when their stock isn't listed. */
export const businessCategory = pgTable(
  "business_category",
  {
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    categoryId: text().notNull().references(() => partCategory.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.categoryId] }), index().on(t.categoryId)],
);

/** Brands a dealer is authorised for (claims shown as "authorised dealer" once verified). */
export const businessBrand = pgTable(
  "business_brand",
  {
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    brandId: text().notNull().references(() => brand.id, { onDelete: "cascade" }),
    isAuthorisedDealer: boolean().notNull().default(false),
    authorisationVerified: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.brandId] }), index().on(t.brandId)],
);

export const verificationDocument = pgTable(
  "verification_document",
  {
    id: id(),
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    documentType: documentType().notNull(),
    documentNumber: text(),
    mediaId: text().notNull().references(() => mediaAsset.id, { onDelete: "restrict" }),
    status: documentStatus().notNull().default("pending"),
    reviewerNote: text(),
    reviewedByUserId: text().references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp({ withTimezone: true }),
    uploadedByUserId: text().notNull().references(() => user.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.organizationId), index().on(t.status)],
);

// ---------------------------------------------------------------- inventory (supply)
export const inventoryItem = pgTable(
  "inventory_item",
  {
    id: id(),
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    partId: text().references(() => part.id, { onDelete: "set null" }),
    title: text().notNull(),
    rawPartNumber: text(),
    normalizedPartNumber: text(),
    brandId: text().references(() => brand.id, { onDelete: "set null" }),
    brandText: text(),
    categoryId: text().references(() => partCategory.id, { onDelete: "set null" }),
    description: text(),
    condition: partCondition().notNull().default("new"),
    quantity: integer().notNull().default(1),
    /** Held by placed-but-not-completed orders. available = quantity - reserved. */
    reservedQuantity: integer().notNull().default(0),
    unit: stockUnit().notNull().default("piece"),
    /** Null = price on request. */
    unitPricePaise: money(),
    gstRatePercent: numeric({ precision: 4, scale: 2 }).notNull().default("18"),
    hsnCode: text(),
    minOrderQuantity: integer().notNull().default(1),
    storeLocation: text(), // bin / rack, for the store keeper
    status: inventoryStatus().notNull().default("active"),
    source: inventorySource().notNull().default("manual"),
    importJobId: text(),
    /** Last time a human confirmed this stock still exists. Drives freshness ranking. */
    lastConfirmedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    createdByUserId: text().references(() => user.id, { onDelete: "set null" }),
    searchVector: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(raw_part_number,'') || ' ' || coalesce(normalized_part_number,'') || ' ' || coalesce(brand_text,'') || ' ' || coalesce(description,''))`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.organizationId, t.status),
    index().on(t.partId),
    index().on(t.categoryId),
    index("inventory_pn_trgm").using("gin", t.normalizedPartNumber.op("gin_trgm_ops")),
    index("inventory_title_trgm").using("gin", t.title.op("gin_trgm_ops")),
    index("inventory_search").using("gin", t.searchVector),
    check("inventory_qty_nonneg", sql`${t.quantity} >= 0 and ${t.reservedQuantity} >= 0 and ${t.reservedQuantity} <= ${t.quantity}`),
    check("inventory_price_nonneg", sql`${t.unitPricePaise} is null or ${t.unitPricePaise} >= 0`),
    check("inventory_moq", sql`${t.minOrderQuantity} >= 1`),
  ],
);

export const inventoryMedia = pgTable(
  "inventory_media",
  {
    inventoryItemId: text().notNull().references(() => inventoryItem.id, { onDelete: "cascade" }),
    mediaId: text().notNull().references(() => mediaAsset.id, { onDelete: "cascade" }),
    sortOrder: smallint().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.inventoryItemId, t.mediaId] })],
);

// ---------------------------------------------------------------- semantic search (docs/search.md)
/**
 * Text embeddings of a listing, filled by the background indexer; `contentHash` skips re-embedding
 * when only stock/price changed.
 */
export const listingEmbedding = pgTable(
  "listing_embedding",
  {
    inventoryItemId: text().primaryKey().references(() => inventoryItem.id, { onDelete: "cascade" }),
    contentHash: text().notNull(),
    /** gemini-embedding-2 at 768 dims: same space as listing photos, so text queries also match images. */
    gemini: vector({ dimensions: 768 }),
    /** Row-level failures (e.g. a provider rejecting this text) back off instead of retrying every tick. */
    attempts: smallint().notNull().default(0),
    retryAt: timestamp({ withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [index("listing_embedding_gemini_hnsw").using("hnsw", t.gemini.op("vector_cosine_ops"))],
);

/** Gemini embedding of a listing photo. Null vector + error = the image couldn't be fetched or embedded. */
export const listingImageEmbedding = pgTable(
  "listing_image_embedding",
  {
    mediaId: text().primaryKey().references(() => mediaAsset.id, { onDelete: "cascade" }),
    gemini: vector({ dimensions: 768 }),
    error: text(),
    attempts: smallint().notNull().default(0),
    retryAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("listing_image_embedding_gemini_hnsw").using("hnsw", t.gemini.op("vector_cosine_ops"))],
);

/** Bulk upload from a spreadsheet. Row-level errors are kept so the user can fix and retry. */
export const importJob = pgTable(
  "import_job",
  {
    id: id(),
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    createdByUserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
    filename: text().notNull(),
    status: importStatus().notNull().default("pending"),
    totalRows: integer().notNull().default(0),
    createdRows: integer().notNull().default(0),
    updatedRows: integer().notNull().default(0),
    failedRows: integer().notNull().default(0),
    errors: jsonb().$type<{ row: number; message: string }[]>().notNull().default([]),
    createdAt: createdAt(),
    completedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.organizationId, t.createdAt)],
);

// ---------------------------------------------------------------- requests (demand)
export const partRequest = pgTable(
  "part_request",
  {
    id: id(),
    /** Human-friendly reference, e.g. REQ-7K2M9Q. */
    code: text().notNull().unique(),
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    createdByUserId: text().notNull().references(() => user.id, { onDelete: "restrict" }),
    title: text().notNull(),
    description: text(),
    partId: text().references(() => part.id, { onDelete: "set null" }),
    rawPartNumber: text(),
    normalizedPartNumber: text(),
    brandId: text().references(() => brand.id, { onDelete: "set null" }),
    brandText: text(),
    categoryId: text().references(() => partCategory.id, { onDelete: "set null" }),
    /** Machine the part is for: "Fanuc 0i-MF CNC lathe, spindle motor". Helps suppliers suggest equivalents. */
    machineInfo: text(),
    quantity: integer().notNull(),
    unit: stockUnit().notNull().default("piece"),
    acceptableConditions: partCondition().array().notNull().default(sql`'{new}'::part_condition[]`),
    acceptEquivalents: boolean().notNull().default(true),
    urgency: requestUrgency().notNull().default("urgent"),
    neededBy: timestamp({ withTimezone: true }),
    maxBudgetPaise: money(),
    deliveryPreference: deliveryPreference().notNull().default("either"),
    /** Where the part is needed (defaults to the factory address). */
    lat: doublePrecision().notNull(),
    lng: doublePrecision().notNull(),
    searchRadiusKm: real().notNull().default(25),
    status: requestStatus().notNull().default("open"),
    closedReason: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    recipientsCount: integer().notNull().default(0),
    quotesCount: integer().notNull().default(0),
    /** Alert waves sent so far: wave 1 = top 5 suppliers; later waves widen to more suppliers. */
    waveCount: integer().notNull().default(1),
    /** When the latest alert wave went out — the sweeper widens if no quote arrives after a delay. */
    lastWaveAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    /** Posted in private mode: suppliers don't see who is asking until the buyer accepts their offer. */
    buyerHidden: boolean().notNull().default(false),
    searchVector: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(raw_part_number,'') || ' ' || coalesce(normalized_part_number,'') || ' ' || coalesce(brand_text,'') || ' ' || coalesce(description,'') || ' ' || coalesce(machine_info,''))`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.organizationId, t.status, t.createdAt),
    index().on(t.status, t.expiresAt),
    index().on(t.lat, t.lng),
    index("request_search").using("gin", t.searchVector),
    check("request_qty_pos", sql`${t.quantity} > 0`),
    check("request_radius", sql`${t.searchRadiusKm} > 0 and ${t.searchRadiusKm} <= 300`),
  ],
);

export const requestMedia = pgTable(
  "request_media",
  {
    requestId: text().notNull().references(() => partRequest.id, { onDelete: "cascade" }),
    mediaId: text().notNull().references(() => mediaAsset.id, { onDelete: "cascade" }),
    sortOrder: smallint().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.requestId, t.mediaId] })],
);

/** Which suppliers a request was routed to and why. Also their inbox of incoming requests. */
export const requestRecipient = pgTable(
  "request_recipient",
  {
    requestId: text().notNull().references(() => partRequest.id, { onDelete: "cascade" }),
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    reason: matchReason().notNull(),
    matchScore: real().notNull().default(0),
    distanceKm: real().notNull(),
    matchedItemId: text().references(() => inventoryItem.id, { onDelete: "set null" }),
    /** Which alert wave reached this supplier (1 = five best first). */
    wave: smallint().notNull().default(1),
    notifiedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    seenAt: timestamp({ withTimezone: true }),
    declinedAt: timestamp({ withTimezone: true }),
    declineReason: text(),
  },
  (t) => [primaryKey({ columns: [t.requestId, t.organizationId] }), index().on(t.organizationId, t.notifiedAt)],
);

// ---------------------------------------------------------------- quotes
export const quote = pgTable(
  "quote",
  {
    id: id(),
    requestId: text().notNull().references(() => partRequest.id, { onDelete: "cascade" }),
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    createdByUserId: text().notNull().references(() => user.id, { onDelete: "restrict" }),
    inventoryItemId: text().references(() => inventoryItem.id, { onDelete: "set null" }),
    partDescription: text().notNull(),
    partNumber: text(),
    brandText: text(),
    /** Supplier offers an equivalent rather than the exact part asked for. */
    isEquivalent: boolean().notNull().default(false),
    condition: partCondition().notNull(),
    quantity: integer().notNull(),
    unitPricePaise: money().notNull(),
    gstRatePercent: numeric({ precision: 4, scale: 2 }).notNull().default("18"),
    hsnCode: text(),
    deliveryFeePaise: money().notNull().default(0),
    fulfilmentMode: fulfilmentMode().notNull(),
    /** Minutes until the buyer can have the part in hand. The number that matters most. */
    etaMinutes: integer().notNull(),
    warrantyDays: integer().notNull().default(0),
    paymentTerms: paymentTerms().notNull().default("cash_on_delivery"),
    notes: text(),
    validUntil: timestamp({ withTimezone: true }).notNull(),
    /** Offered in private mode: the buyer sees the seller's name only once the seller confirms the order. */
    sellerHidden: boolean().notNull().default(false),
    status: quoteStatus().notNull().default("submitted"),
    rejectionReason: text(),
    /** V4: technician approval for a substitute/equivalent quote, recorded before ordering. */
    substituteApprovedByUserId: text().references(() => user.id, { onDelete: "set null" }),
    substituteApprovedByName: text(),
    substituteApproverRole: text(),
    substituteApprovedAt: timestamp({ withTimezone: true }),
    substituteApprovalNote: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.requestId, t.status),
    index().on(t.organizationId, t.createdAt),
    // One live quote per supplier per request; they can withdraw and re-quote.
    uniqueIndex("quote_one_live_per_supplier").on(t.requestId, t.organizationId).where(sql`status = 'submitted'`),
    check("quote_qty_pos", sql`${t.quantity} > 0`),
    check("quote_money_nonneg", sql`${t.unitPricePaise} >= 0 and ${t.deliveryFeePaise} >= 0`),
    check("quote_eta_nonneg", sql`${t.etaMinutes} >= 0`),
  ],
);

// ---------------------------------------------------------------- orders
export type PartySnapshot = {
  organizationId: string;
  legalName: string;
  tradeName: string | null;
  gstin: string | null;
  address: string;
  stateCode: string;
  phone: string;
};
export type PartSnapshot = {
  description: string;
  partNumber: string | null;
  brand: string | null;
  condition: string;
  hsnCode: string | null;
  isEquivalent: boolean;
};

/** Immutable record of the technician who approved a substitute before ordering. */
export type SubstituteApproval = {
  approvedByUserId: string | null;
  approvedByName: string;
  approverRole: string;
  approvedAt: string;
  note: string | null;
};

export const order = pgTable(
  "order",
  {
    id: id(),
    code: text().notNull().unique(), // ORD-…
    buyerOrganizationId: text().notNull().references(() => organization.id, { onDelete: "restrict" }),
    sellerOrganizationId: text().notNull().references(() => organization.id, { onDelete: "restrict" }),
    requestId: text().references(() => partRequest.id, { onDelete: "set null" }),
    quoteId: text().unique().references(() => quote.id, { onDelete: "set null" }),
    inventoryItemId: text().references(() => inventoryItem.id, { onDelete: "set null" }),
    placedByUserId: text().notNull().references(() => user.id, { onDelete: "restrict" }),
    status: orderStatus().notNull().default("placed"),
    fulfilmentMode: fulfilmentMode().notNull(),
    quantity: integer().notNull(),
    unit: stockUnit().notNull().default("piece"),
    unitPricePaise: money().notNull(),
    gstRatePercent: numeric({ precision: 4, scale: 2 }).notNull(),
    subtotalPaise: money().notNull(),
    /** Intra-state: CGST+SGST (split equally); inter-state: IGST. */
    cgstPaise: money().notNull().default(0),
    sgstPaise: money().notNull().default(0),
    igstPaise: money().notNull().default(0),
    deliveryFeePaise: money().notNull().default(0),
    totalPaise: money().notNull(),
    currency: text().notNull().default("INR"),
    paymentTerms: paymentTerms().notNull(),
    paymentStatus: paymentStatus().notNull().default("unpaid"),
    buyerPoNumber: text(),
    sellerInvoiceNumber: text(),
    invoiceMediaId: text().references(() => mediaAsset.id, { onDelete: "set null" }),
    /** Copied from the quote. The seller stays unnamed to the buyer while `confirmedAt` is null (lib/privacy.ts). */
    sellerHidden: boolean().notNull().default(false),
    // Legal snapshots at the moment of ordering — never change afterwards.
    buyerSnapshot: jsonb().$type<PartySnapshot>().notNull(),
    sellerSnapshot: jsonb().$type<PartySnapshot>().notNull(),
    partSnapshot: jsonb().$type<PartSnapshot>().notNull(),
    /** Snapshot of the technician approval when a substitute was ordered. */
    substituteApproval: jsonb().$type<SubstituteApproval>(),
    deliveryAddress: text(),
    deliveryLat: doublePrecision(),
    deliveryLng: doublePrecision(),
    /** SHA-256 of the 6-digit handover code the buyer shows at delivery/pickup. */
    handoverCodeHash: text(),
    handoverAttempts: integer().notNull().default(0),
    expectedAt: timestamp({ withTimezone: true }),
    confirmedAt: timestamp({ withTimezone: true }),
    readyAt: timestamp({ withTimezone: true }),
    dispatchedAt: timestamp({ withTimezone: true }),
    deliveredAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelledByOrganizationId: text(),
    cancelReason: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.buyerOrganizationId, t.status, t.createdAt),
    index().on(t.sellerOrganizationId, t.status, t.createdAt),
    index().on(t.requestId),
    check("order_parties_differ", sql`${t.buyerOrganizationId} <> ${t.sellerOrganizationId}`),
    check("order_qty_pos", sql`${t.quantity} > 0`),
    check("order_total_nonneg", sql`${t.totalPaise} >= 0`),
  ],
);

/** Append-only status history: the legal trail of who did what, when. */
export const orderEvent = pgTable(
  "order_event",
  {
    id: id(),
    orderId: text().notNull().references(() => order.id, { onDelete: "cascade" }),
    actorUserId: text().references(() => user.id, { onDelete: "set null" }),
    actorOrganizationId: text(),
    fromStatus: orderStatus(),
    toStatus: orderStatus().notNull(),
    note: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.orderId, t.createdAt)],
);

/**
 * Delivery rider booking + live tracking for one order (1:1). The token in
 * `tracking_token` is a capability URL a rider can open in a browser to share
 * live location without installing the app.
 */
export const orderDelivery = pgTable(
  "order_delivery",
  {
    id: id(),
    orderId: text().notNull().unique().references(() => order.id, { onDelete: "cascade" }),
    status: deliveryStatus().notNull().default("booked"),
    riderName: text().notNull(),
    riderPhone: text().notNull(),
    vehicleNumber: text(),
    trackingToken: text().notNull().unique(),
    pickupLabel: text(),
    pickupLat: doublePrecision(),
    pickupLng: doublePrecision(),
    dropLabel: text(),
    dropLat: doublePrecision(),
    dropLng: doublePrecision(),
    currentLat: doublePrecision(),
    currentLng: doublePrecision(),
    lastLocationAt: timestamp({ withTimezone: true }),
    locationNote: text(),
    bookedByUserId: text().references(() => user.id, { onDelete: "set null" }),
    startedAt: timestamp({ withTimezone: true }),
    deliveredAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.status)],
);

/** Status changes (booked / picked up / in transit / delivered) shown on the tracking timeline. */
export const deliveryEvent = pgTable(
  "delivery_event",
  {
    id: id(),
    deliveryId: text().notNull().references(() => orderDelivery.id, { onDelete: "cascade" }),
    status: deliveryStatus().notNull(),
    lat: doublePrecision(),
    lng: doublePrecision(),
    note: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.deliveryId, t.createdAt)],
);

/**
 * Online payment attempts against a payment gateway (Razorpay, env-gated).
 * Offline payments (cash/UPI on delivery, credit) are still recorded on the
 * order directly; this table only exists for gateway orders and their
 * signature-verified captures. `pay_token` powers the hosted checkout page.
 */
export const payment = pgTable(
  "payment",
  {
    id: id(),
    orderId: text().notNull().references(() => order.id, { onDelete: "restrict" }),
    provider: text().notNull().default("razorpay"),
    providerOrderId: text().notNull().unique(),
    providerPaymentId: text(),
    status: paymentRecordStatus().notNull().default("created"),
    amountPaise: money().notNull(),
    currency: text().notNull().default("INR"),
    payToken: text().notNull().unique(),
    method: text(),
    failureReason: text(),
    verifiedAt: timestamp({ withTimezone: true }),
    paidAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.orderId, t.createdAt),
    index().on(t.status),
    check("payment_amount_positive", sql`${t.amountPaise} >= 100`),
  ],
);

export const review = pgTable(
  "review",
  {
    id: id(),
    orderId: text().notNull().references(() => order.id, { onDelete: "cascade" }),
    reviewerOrganizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    revieweeOrganizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    reviewerUserId: text().references(() => user.id, { onDelete: "set null" }),
    rating: smallint().notNull(),
    partAsDescribed: boolean(),
    onTime: boolean(),
    comment: text(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.orderId, t.reviewerOrganizationId),
    index().on(t.revieweeOrganizationId, t.createdAt),
    check("review_rating_range", sql`${t.rating} between 1 and 5`),
  ],
);

export const dispute = pgTable(
  "dispute",
  {
    id: id(),
    orderId: text().notNull().references(() => order.id, { onDelete: "cascade" }),
    raisedByOrganizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    raisedByUserId: text().notNull().references(() => user.id, { onDelete: "restrict" }),
    reason: disputeReason().notNull(),
    description: text().notNull(),
    evidenceMediaIds: text().array().notNull().default(sql`'{}'::text[]`),
    status: disputeStatus().notNull().default("open"),
    resolution: text(),
    resolvedByUserId: text().references(() => user.id, { onDelete: "set null" }),
    resolvedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.orderId), index().on(t.status)],
);

// ---------------------------------------------------------------- messaging
/** One thread between a buyer and a supplier about a request (and the order that follows). */
export const thread = pgTable(
  "thread",
  {
    id: id(),
    requestId: text().references(() => partRequest.id, { onDelete: "cascade" }),
    orderId: text().references(() => order.id, { onDelete: "cascade" }),
    buyerOrganizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    sellerOrganizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    /** The seller was in private mode when the chat opened, so the buyer doesn't see who they are talking to. */
    sellerHidden: boolean().notNull().default(false),
    lastMessageAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.requestId, t.sellerOrganizationId),
    index().on(t.buyerOrganizationId, t.lastMessageAt),
    index().on(t.sellerOrganizationId, t.lastMessageAt),
  ],
);

export const message = pgTable(
  "message",
  {
    id: id(),
    threadId: text().notNull().references(() => thread.id, { onDelete: "cascade" }),
    senderUserId: text().references(() => user.id, { onDelete: "set null" }),
    senderOrganizationId: text().notNull(),
    body: text(),
    mediaId: text().references(() => mediaAsset.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.threadId, t.createdAt), check("message_not_empty", sql`${t.body} is not null or ${t.mediaId} is not null`)],
);

/** Per-org read cursor for a thread. */
export const threadRead = pgTable(
  "thread_read",
  {
    threadId: text().notNull().references(() => thread.id, { onDelete: "cascade" }),
    organizationId: text().notNull().references(() => organization.id, { onDelete: "cascade" }),
    lastReadAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.threadId, t.organizationId] })],
);

// ---------------------------------------------------------------- notifications
export const notification = pgTable(
  "notification",
  {
    id: id(),
    userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
    organizationId: text().references(() => organization.id, { onDelete: "cascade" }),
    type: text().notNull(), // request.new, quote.new, order.status, verification.result…
    title: text().notNull(),
    body: text().notNull(),
    data: jsonb().$type<Record<string, string>>().notNull().default({}),
    readAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt), index("notification_unread").on(t.userId).where(sql`read_at is null`)],
);

export const pushToken = pgTable(
  "push_token",
  {
    id: id(),
    userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
    token: text().notNull().unique(), // ExponentPushToken[…]
    platform: text().notNull(), // ios | android
    createdAt: createdAt(),
    lastSeenAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index().on(t.userId)],
);

/**
 * Expo push ticket ids waiting for a receipt check (Expo clears receipts after 24h).
 * Kept here rather than in memory so receipts survive restarts and multiple API instances.
 */
export const pushReceipt = pgTable(
  "push_receipt",
  {
    ticketId: text().primaryKey(),
    token: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt)],
);

// ---------------------------------------------------------------- legal, trust & safety
/** Proof that a user accepted a specific version of a legal document (IT Act / DPDP Act 2023 consent record). */
export const legalAcceptance = pgTable(
  "legal_acceptance",
  {
    id: id(),
    userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
    organizationId: text().references(() => organization.id, { onDelete: "cascade" }),
    document: legalDocument().notNull(),
    version: text().notNull(),
    ipAddress: text(),
    userAgent: text(),
    acceptedAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.userId, t.document, t.version, t.organizationId)],
);

export const report = pgTable(
  "report",
  {
    id: id(),
    reporterUserId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
    entityType: text().notNull(), // business | inventory_item | request | message
    entityId: text().notNull(),
    reason: text().notNull(),
    details: text(),
    status: reportStatus().notNull().default("open"),
    actionedByUserId: text().references(() => user.id, { onDelete: "set null" }),
    actionNote: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.status, t.createdAt), index().on(t.entityType, t.entityId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorUserId: text(),
    organizationId: text(),
    action: text().notNull(),
    entityType: text().notNull(),
    entityId: text(),
    ipAddress: text(),
    userAgent: text(),
    meta: jsonb().$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.organizationId, t.createdAt), index().on(t.entityType, t.entityId), index().on(t.actorUserId, t.createdAt)],
);

/** Anonymous search queries — powers "trending searches". No user id is stored. */
export const searchLog = pgTable(
  "search_log",
  {
    id: id(),
    query: text().notNull(),
    resultCount: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt)],
);
