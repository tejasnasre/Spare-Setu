import { create } from "zustand";

export type InventoryDraft = {
  key: string;
  title: string;
  rawPartNumber?: string;
  quantity: number;
  condition?: "new" | "new_old_stock" | "refurbished" | "used_working" | "for_repair";
  unitPricePaise?: number | null;
  brandText?: string;
};

type DraftState = {
  drafts: InventoryDraft[];
  source: "manual" | "photo" | "voice";
  setDrafts: (rows: Omit<InventoryDraft, "key">[], source?: DraftState["source"]) => void;
  addDraft: () => void;
  updateDraft: (key: string, patch: Partial<Omit<InventoryDraft, "key">>) => void;
  removeDraft: (key: string) => void;
  clear: () => void;
};

let seq = 0;
const nextKey = () => `d${Date.now()}-${seq++}`;

/** Scanned codes / OCR lines waiting to be reviewed and saved as stock items. */
export const useInventoryDraftStore = create<DraftState>()((set) => ({
  drafts: [],
  source: "manual",
  setDrafts: (rows, source = "manual") => set({ drafts: rows.map((r) => ({ ...r, key: nextKey() })), source }),
  addDraft: () => set((s) => ({ drafts: [...s.drafts, { key: nextKey(), title: "", quantity: 1 }] })),
  updateDraft: (key, patch) => set((s) => ({ drafts: s.drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)) })),
  removeDraft: (key) => set((s) => ({ drafts: s.drafts.filter((d) => d.key !== key) })),
  clear: () => set({ drafts: [], source: "manual" }),
}));
