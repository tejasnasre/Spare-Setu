import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { translate } from "../i18n";

export const DEFAULT_CHANNEL_ID = "default";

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

/** Android 8+ needs a channel before notifications can show (and before the permission prompt on Android 13+). */
export async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(DEFAULT_CHANNEL_ID, {
    name: translate("notifications.channelDefault"),
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#f59e0a",
  });
}

/** Asks for permission if not decided yet. Returns true when notifications are allowed. */
export async function requestNotificationPermission(): Promise<boolean> {
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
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

/**
 * Expo push token, for remote push later. Needs a physical device, granted permission,
 * and an EAS projectId (`bunx eas-cli init` adds it to app.json). Returns null otherwise.
 */
export async function getExpoPushToken(): Promise<string | null> {
  if (!Device.isDevice) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  const { granted } = await Notifications.getPermissionsAsync();
  if (!granted) return null;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}
