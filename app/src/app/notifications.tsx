import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading } from "@/components/shop";
import { SignInPrompt } from "@/components/shop/catalog";
import { useMarkNotificationsRead, useNotificationsList, useUnreadNotifications } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { notificationRoute } from "@/lib/notifications/use-notifications";
import { ago, label, num } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import type { AppNotification } from "@/lib/types";

function toneFor(type: string): "accent" | "success" | "warning" | "danger" | "default" {
  if (type === "request.new") return "danger";
  if (type === "quote.new" || type === "quote.rejected") return "accent";
  if (type === "order.placed" || type === "order.status") return "success";
  if (type === "verification.result") return "warning";
  return "default";
}

function NotificationRow({
  item,
  onPress,
  busy,
}: {
  item: AppNotification;
  onPress: () => void;
  busy: boolean;
}) {
  const t = useAppTheme();
  const tr = useTranslation();
  const unread = !item.readAt;
  return (
    <Card style={{ gap: t.spacing.xs, borderColor: unread ? t.colors.accent : t.colors.border, borderWidth: unread ? 1.5 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
        <Badge label={label(item.type.replace(/\./g, " "))} tone={toneFor(item.type)} />
        <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
          {ago(item.createdAt)}
        </Text>
      </View>
      <Text variant="label" style={{ fontWeight: unread ? "700" : "500" }}>
        {item.title}
      </Text>
      <Text color="muted">{item.body}</Text>
      {!!notificationRoute(item) && (
        <Button title={busy ? tr("notifications.opening") : tr("notifications.open")} size="sm" variant="secondary" loading={busy} onPress={onPress} style={{ alignSelf: "flex-start" }} />
      )}
    </Card>
  );
}

function NotificationsScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const q = useNotificationsList(false, viewer.signedIn);
  const unread = useUnreadNotifications(viewer.signedIn);
  const markRead = useMarkNotificationsRead();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const hasUnread = unread > 0;

  function open(item: AppNotification) {
    const route = notificationRoute(item);
    if (!route) return;
    setOpeningId(item.id);
    if (!item.readAt) markRead.mutate([item.id]);
    router.push(route as never);
    setOpeningId(null);
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title={tr("account.notifications")}
          right={
            hasUnread ? (
              <Button
                title={tr("notifications.markAllRead")}
                size="sm"
                variant="ghost"
                loading={markRead.isPending && markRead.variables === undefined}
                onPress={() => markRead.mutate(undefined)}
              />
            ) : undefined
          }
        />
      }
      scroll
      style={{ gap: t.spacing.md }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
    >
      {viewer.signedIn && hasUnread && (
        <Text variant="caption" color="muted">
          {tr("notifications.unreadCount", { count: num(unread) })}
        </Text>
      )}
      {!viewer.signedIn && (
        <SignInPrompt icon="bell" title={tr("account.notifications")} body={tr("notifications.signInBody")} />
      )}
      {viewer.signedIn && q.isPending && <Loading />}
      {viewer.signedIn && q.error && <ErrorBox error={q.error} onRetry={() => void q.refetch()} />}
      {viewer.signedIn && !q.isPending && !q.error && items.length === 0 && (
        <EmptyState icon="bell" title={tr("notifications.emptyTitle")} body={tr("notifications.emptyBody")} />
      )}
      {items.map((item) => (
        <NotificationRow key={item.id} item={item} busy={openingId === item.id} onPress={() => open(item)} />
      ))}
      {viewer.signedIn && q.hasNextPage && (
        <Button title={q.isFetchingNextPage ? tr("notifications.loadingOlder") : tr("notifications.loadOlder")} variant="secondary" loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} />
      )}
    </Screen>
  );
}

export default function Notifications() {
  return <NotificationsScreen />;
}
