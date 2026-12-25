/** Response shapes from docs/api.md (only the fields the app reads). */
export type Page<T> = { items: T[]; nextCursor: string | null };

/** Snap and Speak AI: editable request draft extracted from a photo and/or voice note. */
export type RequestDraft = {
  title: string;
  rawPartNumber: string | null;
  brandText: string | null;
  size: string | null;
  quantity: number;
  urgency: "line_down" | "urgent" | "planned";
  description: string | null;
  transcript: string | null;
  uncertain: ("title" | "partNumber" | "brand" | "size" | "quantity" | "urgency")[];
  followUpQuestion: string | null;
};

export type MyBusiness = { id: string; name: string; role: string; verificationStatus: string | null; profileComplete: boolean; acceptsRequests?: boolean | null; privateMode?: boolean | null };

/** Private business profile returned by `GET /v1/businesses/me`. */
export type BusinessProfile = {
  organizationId: string;
  businessType: string;
  legalName: string;
  tradeName: string | null;
  constitution: string;
  gstin: string | null;
  pan: string | null;
  udyamNumber: string | null;
  addressLine1: string;
  addressLine2: string | null;
  landmark: string | null;
  city: string;
  district: string;
  state: string;
  stateCode: string;
  pincode: string;
  lat: number;
  lng: number;
  contactPhone: string;
  contactEmail: string;
  website: string | null;
  description: string | null;
  offersPickup: boolean;
  offersDelivery: boolean;
  deliveryRadiusKm: number;
  acceptsRequests: boolean;
  verificationStatus: string;
  verificationNote?: string | null;
};

export type BusinessProfileUpdate = {
  businessType?: string;
  legalName?: string;
  tradeName?: string | null;
  constitution?: string;
  gstin?: string;
  addressLine1?: string;
  addressLine2?: string | null;
  landmark?: string | null;
  city?: string;
  district?: string;
  pincode?: string;
  contactPhone?: string;
  contactEmail?: string;
  website?: string | null;
  description?: string | null;
  offersPickup?: boolean;
  offersDelivery?: boolean;
  deliveryRadiusKm?: number;
  acceptsRequests?: boolean;
  privateMode?: boolean;
};

export type BusinessProfileResponse = {
  profile: BusinessProfile;
  role: string;
  permissions: Record<string, unknown>;
  categories: { id: string; name: string }[];
  brands: unknown[];
  documents: { id: string; documentType: string; status: string; reviewerNote: string | null; createdAt: string }[];
};

export type Category = { id: string; name: string; slug: string; parentId: string | null; children: Category[] };

export type StockHit = {
  itemId: string;
  title: string;
  partNumber: string | null;
  brand?: string | null;
  condition: string;
  quantity?: number;
  unit: string;
  unitPricePaise: number | null;
  gstRatePercent: string | number | null;
  sellerId: string;
  sellerName: string;
  sellerRating: string | number | null;
  sellerRatingCount: number;
  sellerCity: string | null;
  offersDelivery: boolean;
  distanceKm: number;
  lastConfirmedAt: string;
};

export type MediaAsset = {
  id: string;
  url: string;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
  purpose?: string;
  isPrivate?: boolean;
};

export type RequestMedia = { id: string; url: string; mimeType?: string | null };

export type PartRequest = {
  id: string;
  code: string;
  title: string;
  rawPartNumber: string | null;
  brandText: string | null;
  quantity: number;
  unit: string;
  urgency: "line_down" | "urgent" | "planned";
  status: string;
  quotesCount: number;
  recipientsCount?: number;
  /** Smart Match alert waves sent so far (wave 1 = five best suppliers first). */
  waveCount?: number;
  lastWaveAt?: string;
  createdAt: string;
  expiresAt: string;
  description?: string | null;
  searchRadiusKm?: number;
  neededBy?: string | null;
  machineInfo?: string | null;
  maxBudgetPaise?: number | null;
  acceptableConditions?: Condition[];
  acceptEquivalents?: boolean;
  deliveryPreference?: string;
  brandName?: string | null;
  media?: RequestMedia[];
  distanceKm?: number | null;
  /** Supplier view: the buyer isn't named to us yet. `inDeliveryArea` stands in for the distance. */
  buyerHidden?: boolean;
  inDeliveryArea?: boolean | null;
  closedReason?: string | null;
  seenAt?: string | null;
  declinedAt?: string | null;
};

export type PublicBusiness = {
  id: string | null;
  /** Private mode: only `name` (a stand-in) and `verificationStatus` are sent. */
  hidden?: boolean;
  name: string;
  slug?: string;
  logo?: string | null;
  businessType?: string;
  tradeName?: string | null;
  legalName?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  hasGstin?: boolean;
  gstinMasked?: string | null;
  isMsme?: boolean;
  verificationStatus?: string;
  verifiedAt?: string | null;
  offersPickup?: boolean;
  offersDelivery?: boolean;
  deliveryRadiusKm?: number | null;
  description?: string | null;
  rating?: { avg: number; count: number };
  ordersCompleted?: number;
  memberSince?: string;
};

export type IncomingRequest = {
  id: string;
  code: string;
  title: string;
  rawPartNumber: string | null;
  brandText: string | null;
  quantity: number;
  unit: string;
  urgency: "line_down" | "urgent" | "planned";
  status: string;
  neededBy: string | null;
  expiresAt: string;
  createdAt: string;
  quotesCount: number;
  reason: string;
  distanceKm: number | null;
  matchedItemId: string | null;
  seenAt: string | null;
  declinedAt: string | null;
  buyerName: string;
  buyerHidden?: boolean;
  buyerVerified: boolean;
  myQuoteStatus: string | null;
};

export type RequestRouting = {
  requestId: string;
  organizationId: string;
  reason: string;
  matchScore: number | null;
  distanceKm: number | null;
  matchedItemId: string | null;
  notifiedAt: string;
  seenAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
};

export type InventoryStatus = "active" | "paused" | "out_of_stock" | "archived";

export type InventoryItem = {
  id: string;
  partId?: string | null;
  title: string;
  rawPartNumber: string | null;
  normalizedPartNumber?: string | null;
  brandId?: string | null;
  brandText: string | null;
  categoryId?: string | null;
  description?: string | null;
  condition: Condition;
  quantity: number;
  reservedQuantity: number;
  unit: string;
  unitPricePaise: number | null;
  gstRatePercent: string | number;
  hsnCode?: string | null;
  minOrderQuantity?: number;
  storeLocation?: string | null;
  status: InventoryStatus;
  source?: string;
  lastConfirmedAt: string;
  createdAt?: string;
  updatedAt?: string;
  media?: { id: string; url: string }[];
};

/** V4: exact dimension/seal comparison produced by the rule engine (never by AI). */
export type SubstituteComparison = {
  boreMm: { requested: number; candidate: number; matches: boolean };
  odMm: { requested: number; candidate: number; matches: boolean };
  widthMm: { requested: number; candidate: number; matches: boolean };
  seal: {
    requested: string;
    candidate: string;
    requestedLabel: string;
    candidateLabel: string;
    requestedRaw: string | null;
    candidateRaw: string | null;
    matches: boolean;
    compatible: boolean;
    note: string;
  };
};

export type SubstituteCheck = {
  requiresApproval: boolean;
  verified: boolean | null;
  comparison: SubstituteComparison | null;
  why: string[];
  warning: string | null;
};

export type SubstituteStock = {
  itemId: string;
  sellerId: string;
  sellerName: string;
  title: string;
  condition: string;
  available: number;
  unitPricePaise: number | null;
  distanceKm: number;
  lastConfirmedAt: string;
};

export type SubstituteAlternative = {
  partNumber: string;
  brand: string | null;
  designation: string;
  boreMm: number;
  odMm: number;
  widthMm: number;
  seal: "2RS" | "ZZ" | "open";
  sealRaw: string | null;
  matchType: string;
  verified: boolean;
  comparison: SubstituteComparison;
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
    seal: string;
    sealRaw: string | null;
    exactInStockNearby: boolean;
  } | null;
  alternatives: SubstituteAlternative[];
  disclaimer: string;
};

export type Quote = {
  id: string;
  requestId?: string;
  /** The buyer's list: this seller isn't named yet. On our own offers: we sent it without our name. */
  sellerHidden?: boolean;
  partDescription: string;
  partNumber?: string | null;
  brandText?: string | null;
  condition: string;
  quantity: number;
  unitPricePaise: number;
  gstRatePercent?: string | number | null;
  hsnCode?: string | null;
  deliveryFeePaise: number;
  fulfilmentMode: string;
  etaMinutes: number;
  isEquivalent: boolean;
  warrantyDays: number | null;
  paymentTerms?: string;
  notes?: string | null;
  validUntil?: string;
  rejectionReason?: string | null;
  createdAt?: string;
  status: string;
  distanceKm?: number | null;
  seller?: { name: string; hidden?: boolean; ratingAvg?: string | number; ratingCount?: number; verificationStatus?: string };
  /** V4 technician approval flow for substitute / equivalent offers. */
  requiresApproval?: boolean;
  substituteCheck?: SubstituteCheck | null;
  substituteApprovedByUserId?: string | null;
  substituteApprovedByName?: string | null;
  substituteApproverRole?: string | null;
  substituteApprovedAt?: string | null;
  substituteApprovalNote?: string | null;
};

export type DeliveryStatus = "booked" | "picked_up" | "in_transit" | "delivered" | "cancelled";

export type Delivery = {
  id: string;
  orderId: string;
  status: DeliveryStatus;
  riderName: string;
  riderPhone: string;
  vehicleNumber: string | null;
  pickupLabel: string | null;
  pickupLat: number | null;
  pickupLng: number | null;
  dropLabel: string | null;
  dropLat: number | null;
  dropLng: number | null;
  currentLat: number | null;
  currentLng: number | null;
  lastLocationAt: string | null;
  locationNote: string | null;
  distanceRemainingKm: number | null;
  trackingToken: string;
  trackingUrl: string;
  bookedByUserId?: string | null;
  startedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Order = {
  id: string;
  code: string;
  status: string;
  side: "buyer" | "seller";
  /** The seller offered without its name and hasn't confirmed yet, so the buyer can't see who it is. */
  sellerHidden?: boolean;
  requestId?: string | null;
  quantity: number;
  unit: string;
  totalPaise: number;
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  deliveryFeePaise: number;
  fulfilmentMode: string;
  paymentStatus: string;
  createdAt: string;
  partSnapshot: { description: string; partNumber: string | null; brand: string | null; condition: string };
  substituteApproval?: { approvedByUserId: string | null; approvedByName: string; approverRole: string; approvedAt: string; note: string | null } | null;
  buyerSnapshot: { legalName: string; tradeName: string | null; phone?: string; address: string };
  sellerSnapshot: { legalName: string; tradeName: string | null; phone?: string; address: string };
};

/** Heuristic stock suggestion for a business (nearby demand + sales history + stock gap). */
export type StockRecommendation = {
  key: string;
  title: string;
  partNumber: string | null;
  brandText: string | null;
  unit: string;
  suggestedQuantity: number;
  availableQuantity: number;
  gapQuantity: number;
  score: number;
  source: "nearby_demand" | "sales_history" | "demand_and_sales";
  listingStatus: "none" | "out_of_stock" | "low" | "in_stock";
  inventoryItemId: string | null;
  signals: {
    requestsLast90d: number;
    ownRequestsLast90d: number;
    lineDownRequests: number;
    unmetRequests: number;
    requestedQuantity: number;
    ordersLast180d: number;
    unitsSoldLast180d: number;
  };
};

export type StockRecommendations = {
  generatedAt: string;
  radiusKm: number;
  demandWindowDays: number;
  salesWindowDays: number;
  items: StockRecommendation[];
};

/** An online payment attempt created with the payment gateway (Razorpay). */
export type OnlinePayment = {
  id: string;
  orderId: string;
  provider: string;
  status: "created" | "paid" | "failed";
  amountPaise: number;
  currency: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  method: string | null;
  checkoutUrl: string;
  verifiedAt: string | null;
  paidAt: string | null;
  createdAt: string;
};

export type AppNotification = {
  id: string;
  userId?: string;
  organizationId?: string | null;
  type: string;
  title: string;
  body: string;
  data: Record<string, string>;
  readAt: string | null;
  createdAt: string;
};

/** A problem raised on an order by either party; Spare Setu staff resolve it. */
export type Dispute = {
  id: string;
  orderId: string;
  raisedByOrganizationId: string;
  raisedByUserId: string | null;
  reason: string;
  description: string;
  evidenceMediaIds: string[];
  status: "open" | "under_review" | "resolved" | "rejected";
  resolution: string | null;
  resolvedByUserId: string | null;
  resolvedAt: string | null;
  createdAt: string;
};

export type Me = {
  user?: { id: string; name?: string | null; email?: string | null };
  activeBusinessId?: string | null;
  businesses?: { id: string; name: string; role: string }[];
  unreadNotifications: number;
};

export type Dashboard = {
  verificationStatus: string;
  buyer: { openRequests: number; awaitingDecision: number; activeOrders: number };
  seller: { newRequests: number; activeListings: number; staleListings: number; ordersToConfirm: number; activeOrders: number; liveQuotes: number };
};

// ---------------------------------------------------------------- public browse (/v1/browse)
export type Condition = "new" | "new_old_stock" | "refurbished" | "used_working" | "for_repair";
export type SellerType = "manufacturer" | "dealer" | "distributor" | "repair_shop";
export type Sort = "relevance" | "newest" | "price_asc" | "price_desc" | "nearest";

export type Listing = {
  id: string;
  title: string;
  rawPartNumber: string | null;
  brandName: string | null;
  categoryId: string | null;
  condition: Condition;
  available: number;
  unit: string;
  unitPricePaise: number | null;
  gstRatePercent: string;
  minOrderQuantity: number;
  thumbUrl: string | null;
  sellerId: string;
  sellerName: string;
  sellerCity: string;
  sellerType: SellerType;
  sellerVerified: boolean;
  sellerRating: string | null;
  distanceKm: number | null;
  createdAt: string;
};

/** `semantic`: which provider served the semantic part of a search (docs/search.md); null = keyword-only. */
export type ListingPage = { items: Listing[]; total: number; sort: Sort; nextCursor: string | null; semantic?: "gemini" | "mistral" | null };

export type BrowseCategory = { id: string; name: string; slug: string; parentId: string | null; itemCount: number; children: BrowseCategory[] };

export type Suggestion = { type: "category" | "brand" | "query"; id: string | null; label: string; partNumber?: string | null };

export type Featured = {
  newArrivals: Listing[];
  surplusDeals: Listing[];
  topSellers: { id: string; name: string; businessType: SellerType; city: string; ratingAvg: string | null; ordersCompleted: number; listingCount: number }[];
  popularBrands: { id: string; name: string; listingCount: number }[];
};

export type PublicSeller = {
  id: string;
  name: string;
  businessType: SellerType;
  city: string | null;
  district: string | null;
  verificationStatus: string;
  offersPickup: boolean;
  offersDelivery: boolean;
  deliveryRadiusKm: number | null;
  rating: { avg: number; count: number };
  ordersCompleted: number;
  memberSince: string;
};

export type ItemDetail = {
  item: {
    id: string;
    title: string;
    rawPartNumber: string | null;
    brandName: string | null;
    description: string | null;
    condition: Condition;
    available: number;
    unit: string;
    unitPricePaise: number | null;
    gstRatePercent: string;
    hsnCode: string | null;
    minOrderQuantity: number;
    lastConfirmedAt: string;
    category: { id: string; name: string; parentId: string | null } | null;
    media: { id: string; url: string; width: number | null; height: number | null }[];
  };
  catalogPart: { partNumber: string; name: string; specs: Record<string, string | number> | null; aliases: { alias: string; kind: string }[] } | null;
  seller: PublicSeller | null;
  otherSellers: Listing[];
  similar: Listing[];
};

export type CartIssue = "unavailable" | "out_of_stock" | "insufficient_stock" | "below_min_order" | "price_on_request";
export type CartLinePriced = { inventoryItemId: string; quantity: number; listing: Listing | null; issue: CartIssue | null; subtotalPaise: number; gstPaise: number };
export type CartPrice = {
  sellers: { sellerId: string; sellerName: string; sellerCity: string; lines: CartLinePriced[]; subtotalPaise: number; gstPaise: number; totalPaise: number }[];
  unavailable: CartLinePriced[];
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
  hasIssues: boolean;
};

export type CheckoutResult = {
  placed: { inventoryItemId: string; order: Order; handoverCode: string }[];
  failed: { inventoryItemId: string; error: string }[];
};

// ---------------------------------------------------------------- messaging (/v1/threads)

/** A buyer ↔ supplier conversation about one request, from `GET /v1/threads`. */
export type Thread = {
  id: string;
  requestId: string | null;
  orderId: string | null;
  requestTitle: string | null;
  counterpartyId: string | null;
  counterpartyName: string;
  counterpartyHidden?: boolean;
  lastMessageAt: string;
  lastMessage: string | null;
  unread: number;
};

export type ChatMessage = {
  id: string;
  threadId: string;
  senderUserId: string | null;
  senderOrganizationId: string;
  body: string | null;
  mediaId: string | null;
  createdAt: string;
};

/** Bulk stock upload from `POST /v1/inventory/import`; poll `GET /v1/inventory/imports/:id` while it runs. */
export type ImportJob = {
  id: string;
  filename: string;
  status: "pending" | "processing" | "completed" | "failed";
  totalRows: number;
  createdRows: number;
  updatedRows: number;
  failedRows: number;
  errors: { row: number; message: string }[];
  createdAt: string;
  completedAt: string | null;
};
