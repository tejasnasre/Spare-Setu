import { useEffect } from "react";
import { Platform } from "react-native";
import { api } from "@/lib/api";
import { kv } from "@/lib/storage";
import { getExpoPushToken, requestNotificationPermission } from "./index";

const KEY = "push-token";

/** Returns the token registered from this device, if any (used to unregister on sign-out). */
export function getStoredPushToken(): string | null {
  return kv.getJSON<string>(KEY) ?? null;
}

export function clearStoredPushToken() {
  kv.remove(KEY);
}

async function unregister(t: string) {
  try {
    await api("/v1/me/push-tokens", { method: "DELETE", body: { token: t } });
  } catch {
    // Best-effort: token is dead once signed out / permission revoked.
  }
}

/**
 * Registers this device's Expo push token with the backend once signed in.
 * Safe to call on every launch: skips when the token hasn't changed.
 */
export function usePushRegistration(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;

    (async () => {
      try {
        await requestNotificationPermission();
        const token = await getExpoPushToken();
        if (cancelled || !token) return;
        const stored = getStoredPushToken();
        if (stored === token) return;
        const platform = Platform.OS === "ios" ? "ios" : "android";
        await api("/v1/me/push-tokens", { body: { token, platform } });
        kv.setJSON(KEY, token);
        if (stored && stored !== token) await unregister(stored);
      } catch (e) {
        console.warn("Push token registration failed", e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [signedIn]);
}
