import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { zustandStorage } from "@/lib/storage";
import type { Listing } from "@/lib/types";

type Place = { lat: number; lng: number; label: string };

type BrowseState = {
  recentSearches: string[];
  recentlyViewed: Listing[];
  place: Place | null;
  addSearch: (q: string) => void;
  clearSearches: () => void;
  addViewed: (l: Listing) => void;
  setPlace: (p: Place | null) => void;
};

/** Device-local browsing memory: works for guests, never sent to the server. */
export const useBrowseStore = create<BrowseState>()(
  persist(
    (set) => ({
      recentSearches: [],
      recentlyViewed: [],
      place: null,
      addSearch: (q) => set((s) => ({ recentSearches: [q, ...s.recentSearches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8) })),
      clearSearches: () => set({ recentSearches: [] }),
      addViewed: (l) => set((s) => ({ recentlyViewed: [l, ...s.recentlyViewed.filter((x) => x.id !== l.id)].slice(0, 12) })),
      setPlace: (place) => set({ place }),
    }),
    { name: "browse", version: 1, storage: createJSONStorage(() => zustandStorage) },
  ),
);
