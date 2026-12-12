import { useEffect, useState } from "react";
import { View } from "react-native";
import { LegendList } from "@legendapp/list/react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Button, Chip, ConfirmDialog, Notice, Sheet, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading, SearchBar, StockCard } from "@/components/shop";
import { usePlaceOrder, useStockSearch } from "@/lib/queries";
import { conditionLabels, km, rupees } from "@/lib/format";
import type { StockHit } from "@/lib/types";

const conditionFilters = ["any", "new", "refurbished", "used_working"] as const;

export default function Search() {
  const t = useAppTheme();
  const params = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(params.q ?? "");
  const [q, setQ] = useState(params.q ?? "");
  const [cond, setCond] = useState<(typeof conditionFilters)[number]>("any");
  const [picked, setPicked] = useState<StockHit | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [placed, setPlaced] = useState<{ code: string; orderId: string } | null>(null);

  // Category taps from Home arrive as ?q= (adjust state during render, not in an effect)
  const [lastParam, setLastParam] = useState(params.q);
  if (params.q !== lastParam) {
    setLastParam(params.q);
    if (params.q) {
      setText(params.q);
      setQ(params.q);
    }
  }

  // Debounce typing so we don't hit the rate limit on every key.
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 400);
    return () => clearTimeout(id);
  }, [text]);

  const search = useStockSearch(q);
  const hits = (search.data ?? []).filter((h) => cond === "any" || h.condition === cond);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ padding: t.spacing.lg, paddingBottom: t.spacing.sm, gap: t.spacing.md }}>
        <SearchBar value={text} onChangeText={setText} onSubmit={() => setQ(text.trim())} autoFocus={!params.q} />
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          {conditionFilters.map((c) => (
            <Chip key={c} label={c === "any" ? "All" : conditionLabels[c]} selected={cond === c} onPress={() => setCond(c)} />
          ))}
        </View>
      </View>

      {/* LegendList: virtualized + recycled rows, smooth on low-end Android with long result lists. */}
      <LegendList
        data={hits}
        keyExtractor={(h) => h.itemId}
        estimatedItemSize={132}
        recycleItems
        contentContainerStyle={{ padding: t.spacing.lg, paddingTop: t.spacing.sm, flexGrow: 1 }}
        ItemSeparatorComponent={() => <View style={{ height: t.spacing.md }} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => (
          <StockCard
            hit={item}
            onPress={() => {
              setPicked(item);
              setSheetOpen(true);
            }}
          />
        )}
        ListHeaderComponent={
          hits.length ? (
            <Text variant="caption" color="muted" style={{ marginBottom: t.spacing.md }}>
              {hits.length} in stock near you · best match first
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          q.length < 2 ? (
            <EmptyState
              icon="search"
              title="Find a part nearby"
              body="Search by part number, name or brand. We look across stock of verified sellers around you."
            />
          ) : search.isPending ? (
            <Loading />
          ) : search.error ? (
            <ErrorBox error={search.error} onRetry={() => search.refetch()} />
          ) : (
            <EmptyState
              icon="box"
              title="Not listed nearby"
              body="Post a request. Dealers who deal in this part get alerted even if they haven't listed it."
              action="Post a request"
              onAction={() => router.push({ pathname: "/request", params: { title: q } })}
            />
          )
        }
      />
      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)}>
        {/* keyed so quantity/mode reset per listing; content stays mounted during the close animation */}
        {picked && <BuySheet key={picked.itemId} hit={picked} onClose={() => setSheetOpen(false)} onPlaced={setPlaced} />}
      </Sheet>
      <ConfirmDialog
        open={!!placed}
        onOpenChange={(o) => !o && setPlaced(null)}
        title="Order placed"
        description="Show this code to the seller when you receive the part. It is shown only once, so note it down."
        cancelLabel="Close"
        confirmLabel="View order"
        onConfirm={() => {
          const id = placed?.orderId;
          setPlaced(null);
          if (id) router.push(`/orders/${id}`);
        }}
      >
        <Text variant="display" style={{ letterSpacing: 6, textAlign: "center" }} selectable>
          {placed?.code}
        </Text>
      </ConfirmDialog>
    </SafeAreaView>
  );
}

/** Quick buy: quantity + pickup/delivery, one button. Unpriced items go to a request instead. */
function BuySheet({ hit, onClose, onPlaced }: { hit: StockHit; onClose: () => void; onPlaced: (p: { code: string; orderId: string }) => void }) {
  const t = useAppTheme();
  const [qty, setQty] = useState(1);
  const [mode, setMode] = useState<"pickup" | "seller_delivery">("pickup");
  const place = usePlaceOrder();
  const priced = hit.unitPricePaise != null;

  async function buy() {
    try {
      const res = await place.mutateAsync({ inventoryItemId: hit.itemId, quantity: qty, fulfilmentMode: mode });
      onClose();
      onPlaced({ code: res.handoverCode, orderId: res.order.id });
    } catch {
      // Shown inline via place.error
    }
  }

  return (
    <>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: t.spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text variant="label" numberOfLines={2}>
            {hit.title}
          </Text>
          <Text variant="caption" color="muted">
            {hit.sellerName} · {km(hit.distanceKm)}
          </Text>
        </View>
        <Text variant="heading">{rupees(hit.unitPricePaise)}</Text>
      </View>
      {priced ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
            <Text variant="label" style={{ flex: 1 }}>
              Quantity
            </Text>
            <Button title="−" variant="secondary" size="sm" disabled={qty <= 1} onPress={() => setQty(qty - 1)} />
            <Text variant="heading">{qty}</Text>
            <Button title="+" variant="secondary" size="sm" disabled={hit.quantity != null && qty >= hit.quantity} onPress={() => setQty(qty + 1)} />
          </View>
          <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
            <Chip label="I'll pick up" selected={mode === "pickup"} onPress={() => setMode("pickup")} />
            {hit.offersDelivery && <Chip label="Deliver to me" selected={mode === "seller_delivery"} onPress={() => setMode("seller_delivery")} />}
          </View>
          {place.error && (
            <Notice tone="destructive" title="Couldn't place order">
              {place.error.message}
            </Notice>
          )}
          <Button title={`Order · ${rupees(hit.unitPricePaise! * qty)} + GST`} size="lg" loading={place.isPending} onPress={buy} />
        </>
      ) : (
        <Button
          title="Ask for a price"
          size="lg"
          onPress={() => (onClose(), router.push({ pathname: "/request", params: { title: hit.title, partNumber: hit.partNumber ?? "" } }))}
        />
      )}
    </>
  );
}
