import { useEffect, useState } from "react";
import { Pressable, RefreshControl, View } from "react-native";
import { LegendList } from "@legendapp/list/react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, Notice, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading, SearchBar } from "@/components/shop";
import { SignInPrompt } from "@/components/shop/catalog";
import { StockRecommendationsSummary } from "@/components/inventory/recommendations";
import { useConfirmInventory, useDashboard, useInventory, type InventoryFilters } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { ago, conditionLabel, inventoryStatusLabel, num, rupees, unitFor, unitLabel } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import type { InventoryItem, InventoryStatus } from "@/lib/types";

const STALE_MS = 30 * 864e5;

const statusValues: (InventoryStatus | undefined)[] = [undefined, "active", "paused", "out_of_stock", "archived"];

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
  const tr = useTranslation();
  const stale = isStale(item) && item.status === "active";
  const available = Math.max(0, item.quantity - (item.reservedQuantity ?? 0));
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/inventory/${item.id}`)} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card style={{ gap: t.spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs, flexWrap: "wrap" }}>
          <Badge label={inventoryStatusLabel(item.status)} tone={statusTone(item.status)} />
          {stale && <Badge label={tr("inventory.checkStock")} tone="warning" />}
          <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
            {rupees(item.unitPricePaise)}
            {item.unitPricePaise != null ? tr("inventory.perUnitSuffix", { unit: unitLabel(item.unit) }) : ""}
          </Text>
        </View>
        <Text variant="heading" numberOfLines={2}>
          {item.title}
        </Text>
        <Text color="muted" numberOfLines={1}>
          {[item.rawPartNumber, item.brandText, conditionLabel(item.condition)].filter(Boolean).join(" · ")}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.spacing.sm }}>
          <Text variant="label">
            {tr("inventory.availableLine_other", { count: num(available), unit: unitFor(available, item.unit) })}
            {item.reservedQuantity > 0 ? tr("inventory.reservedSuffix", { count: num(item.reservedQuantity) }) : ""}
          </Text>
          <Text variant="caption" color={stale ? "warning" : "muted"}>
            {tr("inventory.confirmedAgo", { ago: ago(item.lastConfirmedAt) })}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}

function InventoryScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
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
      setConfirmNote(tr(res.confirmed === 1 ? "inventory.confirmedFresh_one" : "inventory.confirmedFresh_other", { count: num(res.confirmed) }));
      void dash.refetch();
    } catch {
      // Shown via error notice.
    }
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ padding: t.spacing.lg, paddingBottom: t.spacing.sm, gap: t.spacing.md }}>
        <ScreenHeader title={tr("inventory.title")} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          <Button title={tr("inventory.addStock")} size="sm" onPress={() => router.push("/inventory/new")} />
          <Button title={tr("inventory.scanLabels")} variant="secondary" size="sm" onPress={() => router.push({ pathname: "/scan", params: { for: "inventory" } })} />
          <Button title={tr("inventory.readRegister")} variant="secondary" size="sm" onPress={() => router.push({ pathname: "/ocr", params: { for: "inventory" } })} />
          <Button title={tr("import.entry")} variant="secondary" size="sm" onPress={() => router.push("/inventory/import")} />
        </View>
        {viewer.business?.privateMode ? <Notice title={tr("privacy.stockTitle")}>{tr("privacy.stockBody")}</Notice> : null}
        <StockRecommendationsSummary />
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <SearchBar value={search} onChangeText={setSearch} />
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {statusValues.map((v) => (
            <Chip key={v ?? "all"} label={v ? inventoryStatusLabel(v) : tr("inventory.statusAll")} selected={status === v} onPress={() => setStatus(v)} />
          ))}
          <Chip label={tr("inventory.needsCheck")} selected={staleOnly} onPress={() => setStaleOnly((v) => !v)} />
        </View>
        {staleCount > 0 && !staleOnly && (
          <Card style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md, padding: t.spacing.md }}>
            <View style={{ flex: 1 }}>
              <Text variant="label">
                {tr(staleCount === 1 ? "inventory.confirmingTitle_one" : "inventory.confirmingTitle_other", { count: num(staleCount) })}
              </Text>
              <Text variant="caption" color="muted">
                {tr("inventory.confirmingBody")}
              </Text>
            </View>
            <Button title={tr("inventory.confirmAll")} size="sm" variant="secondary" loading={confirm.isPending} onPress={() => void confirmAll()} />
          </Card>
        )}
        {confirmNote && (
          <Notice tone="success" title={tr("inventory.stockUpdated")}>
            {confirmNote}
          </Notice>
        )}
        {confirm.error && !confirmNote && (
          <Notice tone="destructive" title={tr("inventory.couldntConfirmStock")}>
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
              title={tr("inventory.noMatchingTitle")}
              body={tr("inventory.noMatchingBody")}
              action={tr("inventory.clearFilters")}
              onAction={() => {
                setSearch("");
                setStatus(undefined);
                setStaleOnly(false);
              }}
            />
          ) : (
            <EmptyState
              icon="box"
              title={tr("inventory.noStockTitle")}
              body={tr("inventory.noStockBody")}
              action={tr("inventory.addFirstItem")}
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
  const tr = useTranslation();
  if (viewer.ready) return <InventoryScreen />;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <SignInPrompt icon="box" title={tr("inventory.title")} body={tr("inventory.signInBody")} />
    </SafeAreaView>
  );
}
