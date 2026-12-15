import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { BrowseCategory, CartPrice, Category, CheckoutResult, Condition, Dashboard, Featured, ItemDetail, ListingPage, MyBusiness, Order, Page, PartRequest, PublicBusiness, Quote, RequestRouting, SellerType, Sort, StockHit, Suggestion } from "./types";

/** Server data lives in React Query, not zustand (see docs/state-and-storage.md). */
export const keys = {
  businesses: ["businesses"] as const,
  dashboard: ["dashboard"] as const,
  categories: ["categories"] as const,
  search: (q: string) => ["search", q] as const,
  requests: ["requests"] as const,
  request: (id: string) => ["request", id] as const,
  orders: (side: string) => ["orders", side] as const,
  order: (id: string) => ["order", id] as const,
};

export const useMyBusinesses = (enabled: boolean) => useQuery({ queryKey: keys.businesses, queryFn: () => api<MyBusiness[]>("/v1/businesses/mine"), enabled });

export const useDashboard = (enabled = true) => useQuery({ queryKey: keys.dashboard, queryFn: () => api<Dashboard>("/v1/me/dashboard"), enabled });

export const useCategories = () => useQuery({ queryKey: keys.categories, queryFn: () => api<Category[]>("/v1/meta/categories"), staleTime: 5 * 60_000 });

export const useStockSearch = (q: string) =>
  useQuery({ queryKey: keys.search(q), queryFn: () => api<StockHit[]>("/v1/inventory/search", { query: { q } }), enabled: q.trim().length >= 2 });

export const useMyRequests = () => useQuery({ queryKey: keys.requests, queryFn: () => api<Page<PartRequest>>("/v1/requests") });

export type RequestDetail =
  | { view: "buyer"; request: PartRequest; quotes: Quote[] }
  | { view: "supplier"; request: PartRequest; buyer: PublicBusiness | null; myQuote: Quote | null; routing: RequestRouting | null };

export const useRequest = (id: string) => useQuery({ queryKey: keys.request(id), queryFn: () => api<RequestDetail>(`/v1/requests/${id}`), enabled: !!id });

export type RequestPatch = {
  title?: string;
  description?: string;
  rawPartNumber?: string;
  brandText?: string;
  machineInfo?: string;
  quantity?: number;
  maxBudgetPaise?: number;
  acceptableConditions?: Condition[];
};

export function useUpdateRequest(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RequestPatch) => api<PartRequest>(`/v1/requests/${id}`, { method: "PATCH", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.request(id) });
      qc.invalidateQueries({ queryKey: keys.requests });
    },
  });
}

export function useWidenRequest(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (radiusKm: number) => api<{ request: PartRequest; inStockNearby: StockHit[] }>(`/v1/requests/${id}/widen`, { body: { radiusKm } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.request(id) });
      qc.invalidateQueries({ queryKey: keys.requests });
    },
  });
}

export function useCancelRequest(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason: "found_elsewhere" | "repaired_in_house" | "no_longer_needed" | "wrong_details" | "other") =>
      api<{ ok: true }>(`/v1/requests/${id}/cancel`, { body: { reason } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.request(id) });
      qc.invalidateQueries({ queryKey: keys.requests });
      qc.invalidateQueries({ queryKey: keys.dashboard });
      qc.invalidateQueries({ queryKey: ["incoming"] });
    },
  });
}

export const useOrders = (side: "buyer" | "seller" | "any") =>
  useQuery({ queryKey: keys.orders(side), queryFn: () => api<Page<Order>>("/v1/orders", { query: { side: side === "any" ? undefined : side } }) });

export const useOrder = (id: string) => useQuery({ queryKey: keys.order(id), queryFn: () => api<{ order: Order; counterparty: Order["sellerSnapshot"]; events?: { id: string; status: string; note: string | null; createdAt: string }[] }>(`/v1/orders/${id}`) });

export type NewRequest = {
  title: string;
  rawPartNumber?: string;
  brandText?: string;
  quantity: number;
  urgency: "line_down" | "urgent" | "planned";
  description?: string;
  acceptEquivalents?: boolean;
  mediaIds?: string[];
};

export function useCreateRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewRequest) => api<{ request: PartRequest; inStockNearby: StockHit[] }>("/v1/requests", { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.requests });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export function useAcceptQuote(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (quoteId: string) => api<{ order: Order; handoverCode: string }>(`/v1/quotes/${quoteId}/accept`, { body: {} }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.request(requestId) });
      qc.invalidateQueries({ queryKey: keys.requests });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

export function usePlaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { inventoryItemId: string; quantity: number; fulfilmentMode: "pickup" | "seller_delivery" }) =>
      api<{ order: Order; handoverCode: string }>("/v1/orders", { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["orders"] }),
  });
}

// ---------------------------------------------------------------- public browse (works signed out)

export type ListingFilters = {
  q?: string;
  categoryId?: string;
  brandId?: string;
  sellerId?: string;
  condition?: Condition;
  sellerType?: SellerType;
  verifiedOnly?: boolean;
  priceMinPaise?: number;
  priceMaxPaise?: number;
  sort?: Sort;
  lat?: number;
  lng?: number;
};

export const useBrowseCategories = () =>
  useQuery({ queryKey: ["browse", "categories"], queryFn: () => api<BrowseCategory[]>("/v1/browse/categories"), staleTime: 5 * 60_000 });

export const useBrowseBrands = () =>
  useQuery({ queryKey: ["browse", "brands"], queryFn: () => api<{ id: string; name: string }[]>("/v1/browse/brands"), staleTime: 10 * 60_000 });

export const useFeatured = () => useQuery({ queryKey: ["browse", "featured"], queryFn: () => api<Featured>("/v1/browse/featured") });

export const useTrending = () => useQuery({ queryKey: ["browse", "trending"], queryFn: () => api<string[]>("/v1/browse/trending"), staleTime: 5 * 60_000 });

export const useSuggest = (q: string) =>
  useQuery({
    queryKey: ["browse", "suggest", q],
    queryFn: () => api<Suggestion[]>("/v1/browse/suggest", { query: { q } }),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

/** Paged listings. `q` switches to ranked search; otherwise browse by category/brand/seller. */
export const useListings = (f: ListingFilters, enabled = true) =>
  useInfiniteQuery({
    queryKey: ["browse", "listings", f],
    queryFn: ({ pageParam }) =>
      api<ListingPage>(f.q ? "/v1/browse/search" : "/v1/browse/items", { query: { ...f, cursor: pageParam ?? undefined, limit: 20 } }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });

export const useItem = (id: string, at?: { lat: number; lng: number } | null) =>
  useQuery({ queryKey: ["browse", "item", id, at?.lat, at?.lng], queryFn: () => api<ItemDetail>(`/v1/browse/items/${id}`, { query: { lat: at?.lat, lng: at?.lng } }) });

export const useCartPrice = (lines: { inventoryItemId: string; quantity: number }[]) =>
  useQuery({
    queryKey: ["browse", "cart", lines],
    queryFn: () => api<CartPrice>("/v1/browse/cart/price", { body: { lines } }),
    enabled: lines.length > 0,
    placeholderData: keepPreviousData,
  });

export function useCheckout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { lines: { inventoryItemId: string; quantity: number; fulfilmentMode: "pickup" | "seller_delivery" }[]; deliveryAddress?: string }) =>
      api<CheckoutResult>("/v1/orders/checkout", { body }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["browse"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}
