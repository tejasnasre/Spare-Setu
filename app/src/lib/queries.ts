import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { Category, Dashboard, MyBusiness, Order, Page, PartRequest, Quote, StockHit } from "./types";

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

export const useDashboard = () => useQuery({ queryKey: keys.dashboard, queryFn: () => api<Dashboard>("/v1/me/dashboard") });

export const useCategories = () => useQuery({ queryKey: keys.categories, queryFn: () => api<Category[]>("/v1/meta/categories"), staleTime: 5 * 60_000 });

export const useStockSearch = (q: string) =>
  useQuery({ queryKey: keys.search(q), queryFn: () => api<StockHit[]>("/v1/inventory/search", { query: { q } }), enabled: q.trim().length >= 2 });

export const useMyRequests = () => useQuery({ queryKey: keys.requests, queryFn: () => api<Page<PartRequest>>("/v1/requests") });

export const useRequest = (id: string) =>
  useQuery({ queryKey: keys.request(id), queryFn: () => api<{ view: "buyer" | "supplier"; request: PartRequest; quotes?: Quote[] }>(`/v1/requests/${id}`) });

export const useOrders = (side: "buyer" | "seller" | "any") =>
  useQuery({ queryKey: keys.orders(side), queryFn: () => api<Page<Order>>("/v1/orders", { query: { side: side === "any" ? undefined : side } }) });

export const useOrder = (id: string) => useQuery({ queryKey: keys.order(id), queryFn: () => api<{ order: Order; counterparty: Order["sellerSnapshot"]; events?: { id: string; status: string; note: string | null; createdAt: string }[] }>(`/v1/orders/${id}`) });

export type NewRequest = { title: string; rawPartNumber?: string; brandText?: string; quantity: number; urgency: "line_down" | "urgent" | "planned"; description?: string; acceptEquivalents?: boolean };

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
