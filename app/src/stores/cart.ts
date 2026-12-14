import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { zustandStorage } from "@/lib/storage";
import type { Listing } from "@/lib/types";

export type CartLine = { inventoryItemId: string; quantity: number; listing: Listing };

type CartState = {
  lines: CartLine[];
  add: (listing: Listing, quantity?: number) => void;
  setQuantity: (id: string, quantity: number) => void;
  remove: (id: string) => void;
  removeMany: (ids: string[]) => void;
  clear: () => void;
};

/**
 * Guest-friendly cart kept on the device. The listing is a display snapshot only;
 * prices and stock are re-checked with POST /v1/browse/cart/price before checkout.
 */
export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (listing, quantity = Math.max(1, listing.minOrderQuantity)) =>
        set((s) =>
          s.lines.some((l) => l.inventoryItemId === listing.id)
            ? { lines: s.lines.map((l) => (l.inventoryItemId === listing.id ? { ...l, quantity: l.quantity + quantity, listing } : l)) }
            : { lines: [...s.lines, { inventoryItemId: listing.id, quantity, listing }] },
        ),
      setQuantity: (id, quantity) =>
        set((s) => ({ lines: quantity < 1 ? s.lines.filter((l) => l.inventoryItemId !== id) : s.lines.map((l) => (l.inventoryItemId === id ? { ...l, quantity } : l)) })),
      remove: (id) => set((s) => ({ lines: s.lines.filter((l) => l.inventoryItemId !== id) })),
      removeMany: (ids) => set((s) => ({ lines: s.lines.filter((l) => !ids.includes(l.inventoryItemId)) })),
      clear: () => set({ lines: [] }),
    }),
    { name: "cart", version: 1, storage: createJSONStorage(() => zustandStorage) },
  ),
);

export const useCartCount = () => useCartStore((s) => s.lines.length);
export const useCartQuantity = (id: string) => useCartStore((s) => s.lines.find((l) => l.inventoryItemId === id)?.quantity ?? 0);
