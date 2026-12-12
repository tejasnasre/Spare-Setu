import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { requestNotificationPermission } from "./index";

/**
 * Mount once in the root layout:
 * - asks for notification permission on app open
 * - opens `data.url` (an app route) when a notification is tapped, including cold start.
 */
export function useNotifications() {
  useEffect(() => {
    requestNotificationPermission().catch((e) => console.warn("Notification permission failed", e));

    const open = (n: Notifications.Notification) => {
      const url = n.request.content.data?.url;
      if (typeof url === "string") router.push(url as never);
    };

    const last = Notifications.getLastNotificationResponse();
    if (last) open(last.notification);

    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    return () => sub.remove();
  }, []);
}
