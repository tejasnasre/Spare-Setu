import { useState } from "react";
import { Pressable, RefreshControl, View } from "react-native";
import { LegendList } from "@legendapp/list/react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Badge, Card, Chip, Icon, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading } from "@/components/shop";
import { useIncomingRequests } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { SignInPrompt } from "@/components/shop/catalog";
import { ago, label, urgencyLabels } from "@/lib/format";
import type { IncomingRequest } from "@/lib/types";

const urgencyTone = { line_down: "danger", urgent: "warning", planned: "default" } as const;

const reasonLabels: Record<string, string> = {
  stock_match: "Matches your stock",
  catalog_match: "Catalog match",
  category_dealer: "Deals in this category",
  nearby_supplier: "Nearby supplier",
};

const quoteTone = (status: string | null | undefined) => {
  if (status === "submitted") return "accent" as const;
  if (status === "accepted") return "success" as const;
  if (status === "rejected" || status === "expired") return "danger" as const;
  return "default" as const;
};

function IncomingRow({ item }: { item: IncomingRequest }) {
  const t = useAppTheme();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/requests/${item.id}`)} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card style={{ gap: t.spacing.sm }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.spacing.xs }}>
          <Badge label={urgencyLabels[item.urgency]} tone={urgencyTone[item.urgency]} />
          {!item.seenAt && <Badge label="New" tone="accent" />}
          {item.declinedAt ? (
            <Badge label="Declined" tone="default" />
          ) : item.myQuoteStatus ? (
            <Badge label={item.myQuoteStatus === "submitted" ? "Offer sent" : `Offer ${label(item.myQuoteStatus)}`} tone={quoteTone(item.myQuoteStatus)} />
          ) : (
            <Badge label="Not quoted" tone="warning" />
          )}
          <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
            {item.distanceKm != null ? `${item.distanceKm.toFixed(1)} km` : ""}
          </Text>
        </View>
        <Text variant="heading" numberOfLines={2}>
          {item.title}
        </Text>
        <Text color="muted" numberOfLines={2}>
          {[`${item.quantity} ${item.unit}`, item.rawPartNumber, item.brandText].filter(Boolean).join(" · ")}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
          <Icon name={item.buyerVerified ? "verified" : "store"} size={14} color={item.buyerVerified ? "accent" : "muted"} />
          <Text variant="caption" color="muted" style={{ flex: 1 }} numberOfLines={1}>
            {item.buyerName} · {reasonLabels[item.reason] ?? label(item.reason)} · {ago(item.createdAt)}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text variant="caption" color="muted">
            Expires {new Date(item.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
          </Text>
          <Text variant="label" color="link">
            View & quote →
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}

function InboxScreen() {
  const t = useAppTheme();
  const [showAll, setShowAll] = useState(false);
  const q = useIncomingRequests(showAll);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ padding: t.spacing.lg, paddingBottom: t.spacing.sm, gap: t.spacing.md }}>
        <ScreenHeader title="Requests for you" />
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          <Chip label="Waiting" selected={!showAll} onPress={() => setShowAll(false)} />
          <Chip label="All" selected={showAll} onPress={() => setShowAll(true)} />
        </View>
      </View>
      <LegendList
        key={String(showAll)}
        data={items}
        keyExtractor={(i) => i.id}
        estimatedItemSize={170}
        contentContainerStyle={{ padding: t.spacing.lg, paddingTop: t.spacing.sm, flexGrow: 1 }}
        ItemSeparatorComponent={() => <View style={{ height: t.spacing.md }} />}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
        onEndReached={() => {
          if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => <IncomingRow item={item} />}
        ListFooterComponent={q.isFetchingNextPage ? <Loading /> : null}
        ListEmptyComponent={
          q.isPending ? (
            <Loading />
          ) : q.error ? (
            <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
          ) : (
            <EmptyState
              icon="bell"
              title={showAll ? "Nothing here yet" : "No requests waiting"}
              body="When a nearby factory needs a part you stock or deal in, it shows up here. Keep your stock list fresh so we can match you."
              action="Check again"
              onAction={() => void q.refetch()}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

export default function Incoming() {
  const viewer = useViewer();
  const t = useAppTheme();
  if (viewer.ready) return <InboxScreen />;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <SignInPrompt icon="bell" title="Requests for you" body="Sign in with your business to see nearby requests and send offers." />
    </SafeAreaView>
  );
}
