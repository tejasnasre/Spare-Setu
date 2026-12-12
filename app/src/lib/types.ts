/** Response shapes from docs/api.md (only the fields the app reads). */
export type Page<T> = { items: T[]; nextCursor: string | null };

export type MyBusiness = { id: string; name: string; role: string; verificationStatus: string | null; profileComplete: boolean };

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
  createdAt: string;
  expiresAt: string;
  description?: string | null;
};

export type Quote = {
  id: string;
  partDescription: string;
  condition: string;
  quantity: number;
  unitPricePaise: number;
  deliveryFeePaise: number;
  fulfilmentMode: string;
  etaMinutes: number;
  isEquivalent: boolean;
  warrantyDays: number | null;
  status: string;
  distanceKm: number;
  seller: { name: string; ratingAvg?: string | number; ratingCount?: number; verificationStatus?: string };
};

export type Order = {
  id: string;
  code: string;
  status: string;
  side: "buyer" | "seller";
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
  buyerSnapshot: { legalName: string; tradeName: string | null; phone?: string; address: string };
  sellerSnapshot: { legalName: string; tradeName: string | null; phone?: string; address: string };
};

export type Dashboard = {
  verificationStatus: string;
  buyer: { openRequests: number; awaitingDecision: number; activeOrders: number };
  seller: { newRequests: number; activeListings: number; staleListings: number; ordersToConfirm: number; activeOrders: number; liveQuotes: number };
};
