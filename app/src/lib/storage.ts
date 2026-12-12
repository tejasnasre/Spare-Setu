import { createMMKV } from "react-native-mmkv";
import type { StateStorage } from "zustand/middleware";

/**
 * App-wide key-value storage (MMKV: synchronous and fast).
 * Not for secrets. Auth tokens stay in expo-secure-store (see auth-client.ts).
 */
export const storage = createMMKV({ id: "spare-setu" });

/** Typed JSON helpers on top of MMKV. */
export const kv = {
  getJSON<T>(key: string): T | undefined {
    const raw = storage.getString(key);
    if (raw == null) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  },
  setJSON(key: string, value: unknown) {
    storage.set(key, JSON.stringify(value));
  },
  remove: (key: string) => storage.remove(key),
};

/** Zustand `persist` adapter backed by MMKV. */
export const zustandStorage: StateStorage = {
  getItem: (name) => storage.getString(name) ?? null,
  setItem: (name, value) => storage.set(name, value),
  removeItem: (name) => {
    storage.remove(name);
  },
};
