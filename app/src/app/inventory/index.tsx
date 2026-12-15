import { useEffect, useState } from "react";
import { Pressable, RefreshControl, View } from "react-native";
import { LegendList } from "@legendapp/list/react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, Notice, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading, SearchBar } from "@/components/shop";
import { SignInPrompt } from "@/components/shop/catalog";
import { useConfirmInventory, useDashboard, useInventory, type InventoryFilters } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { ago, conditionLabels, rupees } from "@/lib/format";
import type { InventoryItem, InventoryStatus } from "@/lib/types";

const STALE_MS = 30 * 864e5;

const statusOptions: { value: InventoryStatus | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "out_of_stock", label: "Sold out" },
  { value: "archived", label: "Archived" },
];

function statusLabel(status: InventoryStatus) {
  return status === "out_of_stock" ? "Sold out" : status === "active" ? "Active" : status === "paused" ? "Paused" : "Archived";
}

function statusTone(status: InventoryStatus) {
  if (status === "active") return "success" as const;
  if (status === "paused") return "warning" as const;
  if (status === "out_of_stock") return "danger" as const;
  return "default" as const;
}

function isStale(item: InventoryItem) {
  return Date.now() - new Date(item.lastConfirmedAt).getTime() > STALE_MS;
}

function InventoryRow({ item }: { item: InventoryItem }) {
  const t = useAppTheme();
  const stale = isStale(item) && item.status === "active";
  const available = Math.max(0, item.quantity - (item.reservedQuantity ?? 0));
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/inventory/${item.id}`)} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card style={{ gap: t.spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs, flexWrap: "wrap" }}>
          <Badge label={statusLabel(item.status)} tone={statusTone(item.status)} />
          {stale && <Badge label="Check stock" tone="warning" />}
          <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
            {rupees(item.unitPricePaise)}
            {item.unitPricePaise != null ? ` / ${item.unit}` : ""}
          </Text>
        </View>
        <Text variant="heading" numberOfLines={2}>
          {item.title}
        </Text>
        <Text color="muted" numberOfLines={1}>
          {[item.rawPartNumber, item.brandText, conditionLabels[item.condition] ?? item.condition].filter(Boolean).join(" · ")}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.spacing.sm }}>
          <Text variant="label">
            {available} {item.unit}
            {available === 1 ? "" : "s"} available
            {item.reservedQuantity > 0 ? ` · ${item.reservedQuantity} reserved` : ""}
          </Text>
          <Text variant="caption" color={stale ? "warning" : "muted"}>
            Confirmed {ago(item.lastConfirmedAt)}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}

function InventoryScreen() {
  const t = useAppTheme();
  const viewer = useViewer();
  const dash = useDashboard(viewer.ready);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState<InventoryStatus | undefined>(undefined);
  const [staleOnly, setStaleOnly] = useState(false);
  const [confirmNote, setConfirmNote] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const filters: InventoryFilters = { q: debounced || undefined, status, stale: staleOnly || undefined };
  const q = useInventory(filters, viewer.ready);
  const confirm = useConfirmInventory();
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const staleCount = dash.data?.seller.staleListings ?? 0;

  async function confirmAll() {
    setConfirmNote(null);
    try {
      const res = await confirm.mutateAsync(undefined);
      setConfirmNote(`${res.confirmed} active listing${res.confirmed === 1 ? "" : "s"} confirmed fresh.`);
      void dash.refetch();
    } catch {
      // Shown via error notice.
    }
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ padding: t.spacing.lg, paddingBottom: t.spacing.sm, gap: t.spacing.md }}>
        <ScreenHeader title="My stock" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          <Button title="Add stock" size="sm" onPress={() => router.push("/inventory/new")} />
          <Button title="Scan labels" variant="secondary" size="sm" onPress={() => router.push({ pathname: "/scan", params: { for: "inventory" } })} />
          <Button title="Read register" variant="secondary" size="sm" onPress={() => router.push({ pathname: "/ocr", params: { for: "inventory" } })} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <SearchBar value={search} onChangeText={setSearch} />
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {statusOptions.map((o) => (
            <Chip key={o.label} label={o.label} selected={status === o.value} onPress={() => setStatus(o.value)} />
          ))}
          <Chip label="Needs check" selected={staleOnly} onPress={() => setStaleOnly((v) => !v)} />
        </View>
        {staleCount > 0 && !staleOnly && (
          <Card style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md, padding: t.spacing.md }}>
            <View style={{ flex: 1 }}>
              <Text variant="label">
                {staleCount} listing{staleCount === 1 ? "" : "s"} need confirming
              </Text>
              <Text variant="caption" color="muted">
                Stock older than 30 days ranks lower. Confirm which items are still available.
              </Text>
            </View>
            <Button title="Confirm all" size="sm" variant="secondary" loading={confirm.isPending} onPress={() => void confirmAll()} />
          </Card>
        )}
        {confirmNote && (
          <Notice tone="success" title="Stock updated">
            {confirmNote}
          </Notice>
        )}
        {confirm.error && !confirmNote && (
          <Notice tone="destructive" title="Couldn't confirm stock">
            {confirm.error.message}
          </Notice>
        )}
      </View>

      <LegendList
        key={`${status ?? "all"}-${staleOnly}`}
        data={items}
        keyExtractor={(i) => i.id}
        estimatedItemSize={160}
        contentContainerStyle={{ padding: t.spacing.lg, paddingTop: t.spacing.sm, flexGrow: 1 }}
        ItemSeparatorComponent={() => <View style={{ height: t.spacing.md }} />}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
        onEndReached={() => {
          if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => <InventoryRow item={item} />}
        ListFooterComponent={q.isFetchingNextPage ? <Loading /> : null}
        ListEmptyComponent={
          q.isPending ? (
            <Loading />
          ) : q.error ? (
            <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
          ) : debounced || status || staleOnly ? (
            <EmptyState
              icon="box"
              title="No matching stock"
              body="Try a different search or clear the filters."
              action="Clear filters"
              onAction={() => {
                setSearch("");
                setStatus(undefined);
                setStaleOnly(false);
              }}
            />
          ) : (
            <EmptyState
              icon="box"
              title="No stock listed yet"
              body="Add parts manually, scan their labels, or read a stock register photo to build your list. Nearer buyers find you faster."
              action="Add first item"
              onAction={() => router.push("/inventory/new")}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

export default function Inventory() {
  const viewer = useViewer();
  const t = useAppTheme();
  if (viewer.ready) return <InventoryScreen />;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <SignInPrompt icon="box" title="My stock" body="Sign in with your business to list spare parts, keep stock fresh, and get matched to nearby requests." />
    </SafeAreaView>
  );
}
