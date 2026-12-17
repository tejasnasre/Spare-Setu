import { useEffect } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/queries";
import { requestNotificationPermission } from "./index";

/** Where a backend notification (push tap or inbox row) should open. */
export function notificationRoute(n: { type?: string; data?: Record<string, unknown> }): string | null {
  const data = n.data ?? {};
  if (typeof data.url === "string" && data.url) return data.url;
  if (typeof data.orderId === "string") return `/orders/${data.orderId}`;
  if (typeof data.requestId === "string") return `/requests/${data.requestId}`;
  if (n.type === "verification.result" || typeof data.status === "string") return "/account";
  if (typeof data.threadId === "string") return `/messages/${data.threadId}`;
  return null;
}

let navigatorReady = false;
let pendingRoute: string | null = null;

function openNotification(notification: Notifications.Notification) {
  const route = notificationRoute({
    type: notification.request.content.data?.type as string | undefined,
    data: (notification.request.content.data ?? {}) as Record<string, unknown>,
  });
  if (!route) return;
  if (navigatorReady) router.push(route as never);
  else pendingRoute = route;
}

// Register at module load so a tap that launches the app (especially on iOS) isn't missed.
if (Platform.OS !== "web") {
  Notifications.addNotificationResponseReceivedListener((response) => openNotification(response.notification));
}

/**
 * Mount once in the root layout:
 * - asks for notification permission on app open
 * - opens the right screen when a push notification is tapped, including cold start
 * - refreshes notification queries when a push arrives in the foreground
 */
export function useNotifications() {
  const qc = useQueryClient();

  useEffect(() => {
    requestNotificationPermission().catch((e) => console.warn("Notification permission failed", e));

    const invalidate = () => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: keys.me });
      void qc.invalidateQueries({ queryKey: keys.dashboard });
      void qc.invalidateQueries({ queryKey: ["incoming"] });
    };

    navigatorReady = true;

    // Cold start: the response listener may not have fired before navigation mounted.
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      if (!pendingRoute) openNotification(last.notification);
      Notifications.clearLastNotificationResponse();
    }
    if (pendingRoute) {
      const route = pendingRoute;
      pendingRoute = null;
      router.push(route as never);
    }

    const receivedSub = Notifications.addNotificationReceivedListener(() => invalidate());
    return () => {
      navigatorReady = false;
      receivedSub.remove();
    };
  }, [qc]);
}
