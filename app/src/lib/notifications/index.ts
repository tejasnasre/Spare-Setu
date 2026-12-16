import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidImportance, IosAuthorizationStatus } from "expo-notifications";
import { translate } from "../i18n";

export const DEFAULT_CHANNEL_ID = "default";
export const URGENT_CHANNEL_ID = "urgent";

/** How notifications behave while the app is in the foreground. Call once at startup. */
export function configureNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Android 8+ needs a channel before notifications can show (and before the permission
 * prompt on Android 13+). `urgent` matches the channel the backend uses for line-down alerts.
 */
export async function ensureAndroidChannels() {
  if (Platform.OS !== "android") return;
  const lightColor = "#f59e0a";
  await Promise.all([
    Notifications.setNotificationChannelAsync(DEFAULT_CHANNEL_ID, {
      name: translate("notifications.channelDefault"),
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor,
      // Omit `sound` so the channel uses the device's default notification sound.
      // A string here is treated as a custom bundled filename, not "default".
    }),
    Notifications.setNotificationChannelAsync(URGENT_CHANNEL_ID, {
      name: translate("notifications.channelUrgent"),
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250, 250, 250],
      lightColor,
      // Omit `sound` so the channel uses the device's default notification sound.
    }),
  ]);
}

function isAllowed(status: Notifications.NotificationPermissionsStatus): boolean {
  if (status.granted) return true;
  const ios = status.ios;
  return (
    ios?.status === IosAuthorizationStatus.AUTHORIZED ||
    ios?.status === IosAuthorizationStatus.PROVISIONAL ||
    ios?.status === IosAuthorizationStatus.EPHEMERAL
  );
}

let permissionInFlight: Promise<boolean> | null = null;

/** Asks for permission if not decided yet. Returns true when notifications are allowed. */
export function requestNotificationPermission(): Promise<boolean> {
  if (!permissionInFlight) {
    permissionInFlight = (async () => {
      await ensureAndroidChannels();
      const current = await Notifications.getPermissionsAsync();
      if (isAllowed(current)) return true;
      if (!current.canAskAgain) return false;
      const next = await Notifications.requestPermissionsAsync();
      return isAllowed(next);
    })().finally(() => {
      permissionInFlight = null;
    });
  }
  return permissionInFlight;
}

/** Show a local notification right away, or after `seconds`. Returns the notification id. */
export function scheduleLocalNotification(opts: {
  title: string;
  body?: string;
  data?: Record<string, unknown>;
  seconds?: number;
}) {
  const { title, body, data, seconds } = opts;
  return Notifications.scheduleNotificationAsync({
    content: { title, body, data, sound: true },
    trigger: seconds
      ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: DEFAULT_CHANNEL_ID }
      : null,
  });
}

export const cancelNotification = (id: string) => Notifications.cancelScheduledNotificationAsync(id);
export const cancelAllNotifications = () => Notifications.cancelAllScheduledNotificationsAsync();

let warnedMissingProjectId = false;

function easProjectId(): string | null {
  return (
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId ??
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ??
    null
  );
}

/**
 * Expo push token for remote notifications. Needs granted permission and an EAS projectId
 * (`bunx eas-cli init` writes it to app.json, or set EXPO_PUBLIC_EAS_PROJECT_ID).
 * Returns null when unavailable (web, permission denied, missing projectId, offline).
 */
export async function getExpoPushToken(): Promise<string | null> {
  if (Platform.OS === "web") return null;
  const projectId = easProjectId();
  if (!projectId) {
    if (!warnedMissingProjectId) {
      warnedMissingProjectId = true;
      console.warn("Expo push disabled: no EAS projectId. Run `bunx eas-cli init` or set EXPO_PUBLIC_EAS_PROJECT_ID.");
    }
    return null;
  }
  await ensureAndroidChannels();
  const permission = await Notifications.getPermissionsAsync();
  if (!isAllowed(permission)) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch (e) {
    console.warn("Expo push token request failed", e);
    return null;
  }
}
