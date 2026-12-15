import { useEffect } from "react";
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
  if (typeof data.threadId === "string") return "/orders";
  return null;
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

    const open = (n: Notifications.Notification) => {
      const route = notificationRoute({
        type: n.request.content.data?.type as string | undefined,
        data: (n.request.content.data ?? {}) as Record<string, unknown>,
      });
      if (route) router.push(route as never);
    };

    const last = Notifications.getLastNotificationResponse();
    if (last) open(last.notification);

    const responseSub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    const receivedSub = Notifications.addNotificationReceivedListener(() => invalidate());
    return () => {
      responseSub.remove();
      receivedSub.remove();
    };
  }, [qc]);
}
