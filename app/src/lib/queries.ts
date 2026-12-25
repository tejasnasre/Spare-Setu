import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { AppNotification, BrowseCategory, BusinessProfile, BusinessProfileResponse, BusinessProfileUpdate, CartPrice, Category, ChatMessage, CheckoutResult, Condition, Dashboard, Delivery, Dispute, Featured, ImportJob, IncomingRequest, InventoryItem, InventoryStatus, ItemDetail, ListingPage, Me, MyBusiness, OnlinePayment, Order, Page, PartRequest, PublicBusiness, Quote, RequestDraft, RequestRouting, SellerType, Sort, StockHit, StockRecommendations, SubstitutesResult, Suggestion, Thread } from "./types";

/** Server data lives in React Query, not zustand (see docs/state-and-storage.md). */
export const keys = {
  businesses: ["businesses"] as const,
  businessProfile: ["businessProfile"] as const,
  dashboard: ["dashboard"] as const,
  categories: ["categories"] as const,
  search: (q: string) => ["search", q] as const,
  requests: ["requests"] as const,
  request: (id: string) => ["request", id] as const,
  requestSubstitutes: (id: string) => ["request", id, "substitutes"] as const,
  orders: (side: string) => ["orders", side] as const,
  order: (id: string) => ["order", id] as const,
  incoming: (all: boolean) => ["incoming", all] as const,
  inventory: (filters: InventoryFilters) => ["inventory", filters] as const,
  inventoryItem: (id: string) => ["inventory", "item", id] as const,
  stockRecommendations: ["inventory", "recommendations"] as const,
  notifications: ["notifications"] as const,
  me: ["me"] as const,
  threads: ["threads"] as const,
  threadMessages: (id: string) => ["threads", id, "messages"] as const,
};

export const useMyBusinesses = (enabled: boolean) => useQuery({ queryKey: keys.businesses, queryFn: () => api<MyBusiness[]>("/v1/businesses/mine"), enabled });

export const useBusinessProfile = (enabled: boolean) =>
  useQuery({ queryKey: keys.businessProfile, queryFn: () => api<BusinessProfileResponse>("/v1/businesses/me"), enabled });

export function useUpdateBusinessProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BusinessProfileUpdate) => api<BusinessProfile>("/v1/businesses/me", { method: "PATCH", body }),
    onSuccess: (profile) => {
      qc.setQueryData<BusinessProfileResponse>(keys.businessProfile, (old) => (old ? { ...old, profile } : old));
      qc.invalidateQueries({ queryKey: keys.businesses });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

// ---------------------------------------------------------------- KYB verification

export type VerificationDocument = BusinessProfileResponse["documents"][number];

/** Record a document already uploaded to ImageKit with purpose `verification_doc`. */
export function useUploadVerificationDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { documentType: string; documentNumber?: string; mediaId: string }) =>
      api<VerificationDocument>("/v1/businesses/me/documents", { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.businessProfile }),
  });
}

/** Send the business's uploaded documents for review. */
export function useSubmitVerification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ status: string }>("/v1/businesses/me/verification", { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.businessProfile });
      qc.invalidateQueries({ queryKey: keys.businesses });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

// ---------------------------------------------------------------- notifications

export const useMe = (enabled = true) => useQuery({ queryKey: keys.me, queryFn: () => api<Me>("/v1/me"), enabled });

export const useUnreadNotifications = (enabled = true) => useMe(enabled).data?.unreadNotifications ?? 0;

export function useNotificationsList(unread = false, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["notifications", "list", unread],
    queryFn: ({ pageParam }) =>
      api<Page<AppNotification>>("/v1/me/notifications", {
        query: { unread: unread || undefined, cursor: pageParam ?? undefined, limit: 30 },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => api<{ ok: true }>("/v1/me/notifications/read", { body: ids ? { ids } : {} }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: keys.me });
    },
  });
}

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

// ---------------------------------------------------------------- supplier inbox & quotes

export function useIncomingRequests(all = false) {
  return useInfiniteQuery({
    queryKey: keys.incoming(all),
    queryFn: ({ pageParam }) =>
      api<Page<IncomingRequest>>("/v1/requests/incoming", { query: { all: all || undefined, cursor: pageParam ?? undefined, limit: 20 } }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}

export type DeclineReason = "not_in_stock" | "dont_deal_in_this" | "too_far" | "other";

export function useDeclineRequest(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason: DeclineReason) => api<{ ok: true }>(`/v1/requests/${requestId}/decline`, { body: { reason } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["incoming"] });
      qc.invalidateQueries({ queryKey: keys.request(requestId) });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export type QuoteBody = {
  inventoryItemId?: string;
  partDescription: string;
  partNumber?: string;
  brandText?: string;
  isEquivalent?: boolean;
  condition: Condition;
  quantity: number;
  unitPricePaise: number;
  gstRatePercent?: number;
  hsnCode?: string;
  deliveryFeePaise?: number;
  fulfilmentMode: "pickup" | "seller_delivery" | "third_party_courier";
  etaMinutes: number;
  warrantyDays?: number;
  paymentTerms?: string;
  notes?: string;
  validForHours?: number;
};

export function useSubmitQuote(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: QuoteBody) => api<Quote>(`/v1/requests/${requestId}/quotes`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.request(requestId) });
      qc.invalidateQueries({ queryKey: ["incoming"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export function useRejectQuote(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { quoteId: string; reason?: string }) => api<{ ok: true }>(`/v1/quotes/${v.quoteId}/reject`, { body: { reason: v.reason || undefined } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.request(requestId) });
      qc.invalidateQueries({ queryKey: keys.requests });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export function useWithdrawQuote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { quoteId: string; requestId: string }) => api<{ ok: true }>(`/v1/quotes/${v.quoteId}/withdraw`, { body: {} }),
    onSuccess: (_data, v) => {
      qc.invalidateQueries({ queryKey: keys.request(v.requestId) });
      qc.invalidateQueries({ queryKey: ["incoming"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

// ---------------------------------------------------------------- inventory

export type InventoryFilters = { q?: string; status?: InventoryStatus; stale?: boolean };

export function useInventory(filters: InventoryFilters = {}, enabled = true) {
  return useInfiniteQuery({
    queryKey: keys.inventory(filters),
    queryFn: ({ pageParam }) =>
      api<Page<InventoryItem>>("/v1/inventory", {
        query: { q: filters.q || undefined, status: filters.status, stale: filters.stale || undefined, cursor: pageParam ?? undefined, limit: 30 },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });
}

export type InventoryInput = {
  title: string;
  rawPartNumber?: string;
  brandText?: string;
  description?: string;
  condition?: Condition;
  quantity: number;
  unit?: string;
  unitPricePaise?: number | null;
  gstRatePercent?: number;
  hsnCode?: string;
  minOrderQuantity?: number;
  storeLocation?: string;
  status?: InventoryStatus;
  source?: "manual" | "photo" | "voice";
  mediaIds?: string[];
};

export const useInventoryItem = (id: string, enabled = true) =>
  useQuery({
    queryKey: keys.inventoryItem(id),
    queryFn: () => api<InventoryItem>(`/v1/inventory/${id}`),
    enabled: enabled && !!id,
  });

/** Smart stock suggestions: nearby requests + sales history + stock gaps. */
export const useStockRecommendations = (enabled = true, limit?: number) =>
  useQuery({
    queryKey: [...keys.stockRecommendations, limit ?? null],
    queryFn: () => api<StockRecommendations>("/v1/inventory/recommendations", { query: { limit } }),
    enabled,
  });

export function useCreateInventory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: InventoryInput) => api<InventoryItem>("/v1/inventory", { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["inventory"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export function useUpdateInventory(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<InventoryInput>) => api<InventoryItem>(`/v1/inventory/${id}`, { method: "PATCH", body }),
    onSuccess: (item) => {
      qc.setQueryData(keys.inventoryItem(id), item);
      qc.invalidateQueries({ queryKey: ["inventory"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export function useDeleteInventory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true; archived: boolean }>(`/v1/inventory/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["inventory"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export function useConfirmInventory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => api<{ confirmed: number }>("/v1/inventory/confirm", { body: ids ? { ids } : {} }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["inventory"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

/** Upload a CSV register. Small sheets finish before the response; big ones return a running job. */
export function useImportInventory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { filename: string; csv: string }) => api<ImportJob>("/v1/inventory/import", { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inventory"] }),
  });
}

/** Polls every 2 s while the import is still running. Pass null to stop. */
export const useImportJob = (id: string | null) =>
  useQuery({
    queryKey: ["inventory", "import", id],
    queryFn: () => api<ImportJob>(`/v1/inventory/imports/${id}`),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data && (q.state.data.status === "processing" || q.state.data.status === "pending") ? 2000 : false),
  });

export const useOrders = (side: "buyer" | "seller" | "any") =>
  useQuery({ queryKey: keys.orders(side), queryFn: () => api<Page<Order>>("/v1/orders", { query: { side: side === "any" ? undefined : side } }) });

export const useOrder = (id: string) =>
  useQuery({
    queryKey: keys.order(id),
    queryFn: () =>
      api<{
        order: Order;
        counterparty: Order["sellerSnapshot"];
        delivery?: Delivery | null;
        events?: { id: string; status: string; note: string | null; createdAt: string }[];
        disputes?: Dispute[];
        reviews?: { id: string; reviewerOrganizationId: string; rating: number }[];
        canReview?: boolean;
        onlinePaymentsEnabled?: boolean;
      }>(`/v1/orders/${id}`),
    // Live tracking: refresh every 15s while a delivery is being fulfilled.
    refetchInterval: (q) => {
      const data = q.state.data;
      if (!data) return false;
      const activeDelivery = !!data.delivery && ["booked", "picked_up", "in_transit"].includes(data.delivery.status);
      return activeDelivery || data.order.status === "out_for_delivery" ? 15_000 : false;
    },
  });

/** V4 Later: seller books / updates a delivery rider (first booking dispatches the order). */
export function useBookRider(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { riderName: string; riderPhone: string; vehicleNumber?: string }) =>
      api<{ delivery: Delivery; orderStatus: string }>(`/v1/orders/${orderId}/delivery`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.order(orderId) });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export function useUpdateDeliveryLocation(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { lat?: number; lng?: number; status?: "picked_up" | "in_transit"; note?: string }) =>
      api<{ delivery: Delivery }>(`/v1/orders/${orderId}/delivery/location`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.order(orderId) });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

/** Buyer starts (or resumes) an online payment attempt; open `checkoutUrl` in the browser. */
export function useCreateOnlinePayment(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<OnlinePayment>(`/v1/orders/${orderId}/payments`, { body: {} }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.order(orderId) });
    },
  });
}

export function useUpdateOrderStatus(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { status: "confirmed" | "ready_for_pickup" | "out_for_delivery" | "delivered" | "completed" | "cancelled"; note?: string; handoverCode?: string }) =>
      api<Order>(`/v1/orders/${orderId}/status`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.order(orderId) });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: keys.requests });
      qc.invalidateQueries({ queryKey: ["request"] }); // a cancelled order reopens the request's other offers
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

export function useRaiseDispute(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { reason: string; description: string; evidenceMediaIds?: string[] }) =>
      api<Dispute>(`/v1/orders/${orderId}/disputes`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.order(orderId) });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: keys.dashboard });
    },
  });
}

/** Rate a completed order (buyer or seller). Updates the counterparty's rating average server-side. */
export function useSubmitReview(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { rating: number; comment?: string }) => api<{ id: string }>(`/v1/orders/${orderId}/reviews`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.order(orderId) });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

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

/** Snap and Speak AI: photo + voice note → editable request draft. Slow calls fall back after 32 s. */
export function useRequestDraft() {
  return useMutation({
    mutationFn: (body: { imageMediaId?: string; audioMediaId?: string }) =>
      api<{ draft: RequestDraft; provider: string }>("/v1/ai/request-draft", { body, timeoutMs: 32_000 }),
  });
}

/** V3 smart intake: OCR register lines → AI stock rows. */
export function useInventoryAiParse() {
  return useMutation({
    mutationFn: (lines: { text: string }[]) =>
      api<{ items: { title: string; rawPartNumber?: string; brandText?: string; quantity: number; unitPricePaise?: number | null }[]; provider: string }>(
        "/v1/ai/inventory-parse",
        { body: { lines }, timeoutMs: 32_000 },
      ),
  });
}

// ---------------------------------------------------------------- V4 substitute finder & technician approval

/** Rule-based bearing substitutes (dimensions + seal) for a buyer's request. */
export const useRequestSubstitutes = (requestId: string, enabled = true) =>
  useQuery({
    queryKey: keys.requestSubstitutes(requestId),
    queryFn: () => api<SubstitutesResult>(`/v1/requests/${requestId}/substitutes`),
    enabled: !!requestId && enabled,
  });

/** AI plain-language explanation of an already rule-verified alternative. */
export function useExplainSubstitute() {
  return useMutation({
    mutationFn: (body: { requestId: string; partNumber: string }) =>
      api<{ explanation: string; partNumber: string; provider: string }>("/v1/substitutes/explain", { body, timeoutMs: 24_000 }),
  });
}

/** Technician (maintenance role, owner or admin) approves a substitute quote before ordering. */
export function useApproveSubstitute(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ quoteId, note }: { quoteId: string; note?: string }) =>
      api<Quote>(`/v1/quotes/${quoteId}/approve-substitute`, { body: { note: note?.trim() || undefined } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.request(requestId) });
      qc.invalidateQueries({ queryKey: keys.requests });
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

// ---------------------------------------------------------------- messaging (/v1/threads)

export const useThreads = (enabled = true) => useQuery({ queryKey: keys.threads, queryFn: () => api<Thread[]>("/v1/threads"), enabled });

/** Messages for one thread, newest first (the API orders by id desc; perfect for an inverted list). */
export function useThreadMessages(threadId: string) {
  return useInfiniteQuery({
    queryKey: keys.threadMessages(threadId),
    queryFn: ({ pageParam }) => api<Page<ChatMessage>>(`/v1/threads/${threadId}/messages`, { query: { cursor: pageParam ?? undefined, limit: 50 } }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: !!threadId,
  });
}

/** Get-or-create the conversation for a request. Buyer passes the offer it's about; supplier passes nothing. */
export function useStartThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { requestId: string; quoteId?: string }) => api<Thread>("/v1/threads", { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.threads }),
  });
}

export function useSendMessage(threadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { body: string }) => api<ChatMessage>(`/v1/threads/${threadId}/messages`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.threadMessages(threadId) });
      qc.invalidateQueries({ queryKey: keys.threads });
    },
  });
}
