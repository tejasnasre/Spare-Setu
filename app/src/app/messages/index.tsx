import { Pressable, RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Card, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading } from "@/components/shop";
import { SignInPrompt } from "@/components/shop/catalog";
import { useThreads } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { ago, num } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import type { Thread } from "@/lib/types";

function ThreadRow({ item }: { item: Thread }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const unread = item.unread > 0;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/messages/${item.id}`)} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
      <Card style={{ gap: t.spacing.xs, borderColor: unread ? t.colors.accent : t.colors.border, borderWidth: unread ? 1.5 : 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
          <Text variant="label" style={{ flex: 1, fontWeight: unread ? "700" : "500" }} numberOfLines={1}>
            {item.counterpartyHidden ? tr("privacy.nameHidden") : item.counterpartyName}
          </Text>
          {unread && <Badge label={num(item.unread)} tone="accent" />}
          <Text variant="caption" color="muted">
            {ago(item.lastMessageAt)}
          </Text>
        </View>
        {!!item.requestTitle && (
          <Text variant="caption" color="muted" numberOfLines={1}>
            {item.requestTitle}
          </Text>
        )}
        <Text color={unread ? "foreground" : "muted"} numberOfLines={2} style={unread ? { fontWeight: "600" } : undefined}>
          {item.lastMessage ?? tr("messages.attachment")}
        </Text>
      </Card>
    </Pressable>
  );
}

export default function Messages() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const q = useThreads(viewer.signedIn);
  const items = q.data ?? [];

  return (
    <Screen
      scroll
      header={<ScreenHeader title={tr("messages.title")} />}
      style={{ gap: t.spacing.md }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
    >
      {!viewer.signedIn && <SignInPrompt icon="message" title={tr("messages.title")} body={tr("messages.signInBody")} />}
      {viewer.signedIn && q.isPending && <Loading />}
      {viewer.signedIn && q.error && <ErrorBox error={q.error} onRetry={() => void q.refetch()} />}
      {viewer.signedIn && !q.isPending && !q.error && items.length === 0 && (
        <EmptyState icon="message" title={tr("messages.emptyTitle")} body={tr("messages.emptyBody")} />
      )}
      {items.map((item) => (
        <ThreadRow key={item.id} item={item} />
      ))}
    </Screen>
  );
}
