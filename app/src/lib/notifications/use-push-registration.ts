import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import * as Notifications from "expo-notifications";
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

async function unregister(token: string) {
  try {
    await api("/v1/me/push-tokens", { method: "DELETE", body: { token } });
  } catch {
    // Best-effort: token is dead once signed out / permission revoked.
  }
}

/** Fetch this device's current Expo token and sync it with the backend when it changed. */
async function syncPushToken(isCancelled: () => boolean = () => false) {
  await requestNotificationPermission();
  if (isCancelled()) return;
  const token = await getExpoPushToken();
  if (isCancelled() || !token) return;
  const stored = getStoredPushToken();
  if (stored === token) return;
  const platform = Platform.OS === "ios" ? "ios" : "android";
  await api("/v1/me/push-tokens", { body: { token, platform } });
  if (isCancelled()) return;
  kv.setJSON(KEY, token);
  if (stored && stored !== token) await unregister(stored);
}

/**
 * Registers this device's Expo push token with the backend once signed in.
 * Safe to call on every launch: skips when the token hasn't changed.
 */
export function usePushRegistration(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    const sync = () => {
      syncPushToken(isCancelled).catch((e) => console.warn("Push token registration failed", e));
    };

    sync();

    // Native push tokens can roll while the app is running; refresh the Expo token and re-register.
    const tokenSub =
      Platform.OS === "web"
        ? null
        : Notifications.addPushTokenListener(() => sync());

    // Retry on foreground when we have no token yet (e.g. the user just enabled notifications in Settings).
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !getStoredPushToken()) sync();
    });

    return () => {
      cancelled = true;
      tokenSub?.remove();
      appStateSub.remove();
    };
  }, [signedIn]);
}
