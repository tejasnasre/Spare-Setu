import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { TAB_BAR_OVERHANG } from "@/components/tab-bar";
import * as Haptics from "expo-haptics";
import { useAppTheme } from "@/theme";
import { Button, Chip, ConfirmDialog, Icon, Input, Notice, Sheet, Text } from "@/components/ui";
import { EmptyState } from "@/components/shop";
import { PartImage, QtyStepper, openListing } from "@/components/shop/catalog";
import { useCartPrice, useCheckout } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { num, rupees, unitLabel } from "@/lib/format";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import { useCartStore, type CartLine } from "@/stores";
import type { CartIssue, CartPrice, CheckoutResult } from "@/lib/types";

const issueKeys: Record<CartIssue, TranslationKey> = {
  unavailable: "cart.issueUnavailable",
  out_of_stock: "cart.issueOutOfStock",
  insufficient_stock: "cart.issueInsufficientStock",
  below_min_order: "cart.issueBelowMinOrder",
  price_on_request: "cart.issuePriceOnRequest",
};

/**
 * Cart kept on the device (guests too), grouped by seller since each seller fulfils
 * separately. Prices and stock are re-checked live; login is asked for only at Proceed.
 */
export default function Cart() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const lines = useCartStore((s) => s.lines);
  const setQuantity = useCartStore((s) => s.setQuantity);
  const remove = useCartStore((s) => s.remove);
  const priced = useCartPrice(lines.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.quantity })));
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [result, setResult] = useState<CheckoutResult | null>(null);

  const p = priced.data;
  const lineInfo = new Map((p ? [...p.sellers.flatMap((s) => s.lines), ...p.unavailable] : []).map((l) => [l.inventoryItemId, l]));
  const groups = groupBySeller(lines);
  const okLines = lines.filter((l) => p && !lineInfo.get(l.inventoryItemId)?.issue);

  function proceed() {
    if (!viewer.signedIn) return router.push("/sign-in");
    setCheckoutOpen(true);
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm }}>
        <Text variant="title">{tr("cart.title")}</Text>
        {lines.length > 0 && (
          <Text variant="caption" color="muted">
            {tr(lines.length === 1 ? "cart.summary_one" : "cart.summary_other", { items: num(lines.length), sellers: num(groups.length) })}
          </Text>
        )}
      </View>

      {lines.length === 0 ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <EmptyState icon="cart" title={tr("cart.emptyTitle")} body={tr("cart.emptyBody")} action={tr("cart.exploreParts")} onAction={() => router.navigate("/")} />
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: t.spacing.lg, paddingTop: t.spacing.sm, gap: t.spacing.lg, paddingBottom: 140 }}>
            {groups.map((g) => {
              const sp = p?.sellers.find((s) => s.sellerId === g.sellerId);
              return (
                <View key={g.sellerId} style={{ borderRadius: t.radius.lg, borderWidth: 1, borderColor: t.colors.border, overflow: "hidden" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm, padding: t.spacing.md, backgroundColor: t.colors.default }}>
                    <Icon name="store" size={16} color="accent" />
                    <Text variant="label" style={{ flex: 1, fontWeight: "600" }} numberOfLines={1}>
                      {g.sellerName}
                    </Text>
                    <Text variant="caption" color="muted">
                      {g.sellerCity}
                    </Text>
                  </View>
                  {g.lines.map((l, i) => {
                    const info = lineInfo.get(l.inventoryItemId);
                    const unit = info?.listing?.unitPricePaise ?? l.listing.unitPricePaise;
                    return (
                      <View key={l.inventoryItemId} style={{ flexDirection: "row", gap: t.spacing.md, padding: t.spacing.md, borderTopWidth: i ? 1 : 0, borderTopColor: t.colors.divider }}>
                        <Pressable onPress={() => openListing(info?.listing ?? l.listing)}>
                          <PartImage uri={l.listing.thumbUrl} size={72} />
                        </Pressable>
                        <View style={{ flex: 1, gap: t.spacing.xs }}>
                          <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
                            <View style={{ flex: 1 }}>
                              {l.listing.rawPartNumber && (
                                <Text variant="caption" color="muted">
                                  {l.listing.rawPartNumber}
                                </Text>
                              )}
                              <Text variant="label" numberOfLines={2}>
                                {l.listing.title}
                              </Text>
                            </View>
                            <Pressable accessibilityLabel={tr("common.remove")} hitSlop={10} onPress={() => remove(l.inventoryItemId)}>
                              <Icon name="close" size={16} color="muted" />
                            </Pressable>
                          </View>
                          <Text variant="label" style={{ fontWeight: "600" }}>
                            {rupees(unit)}
                            <Text variant="caption" color="muted">
                              {"  "}{tr("cart.perUnit", { unit: unitLabel(l.listing.unit) })}
                            </Text>
                          </Text>
                          {info?.issue && (
                            <Text variant="caption" color="danger" style={{ fontWeight: "600" }}>
                              {tr(issueKeys[info.issue])}
                              {info.issue === "insufficient_stock" && info.listing ? ` · ${tr("cart.onlyLeft", { count: num(info.listing.available) })}` : ""}
                            </Text>
                          )}
                          <QtyStepper compact value={l.quantity} max={info?.listing?.available ?? l.listing.available} onChange={(n) => setQuantity(l.inventoryItemId, n)} />
                        </View>
                      </View>
                    );
                  })}
                  {sp && sp.totalPaise > 0 && (
                    <View style={{ flexDirection: "row", justifyContent: "space-between", padding: t.spacing.md, borderTopWidth: 1, borderTopColor: t.colors.divider }}>
                      <Text variant="caption" color="muted">
                        {tr("cart.sellerTotalInclGst")}
                      </Text>
                      <Text variant="label" style={{ fontWeight: "600" }}>
                        {rupees(sp.totalPaise)}
                      </Text>
                    </View>
                  )}
                </View>
              );
            })}

            {p && <PriceDetails p={p} />}
            {p?.hasIssues && (
              <Notice tone="warning" title={tr("cart.someItemsCantBeOrdered")}>
                {tr("cart.someItemsCantBeOrderedBody")}
              </Notice>
            )}
          </ScrollView>

          {/* Tab bar owns the bottom inset; pad by the Request disc's overhang so it never covers the button. */}
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: TAB_BAR_OVERHANG, backgroundColor: t.colors.background, borderTopWidth: 1, borderTopColor: t.colors.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.md }}>
              <View style={{ flex: 1 }}>
                <Text variant="caption" color="muted">
                  {tr("cart.grandTotal")}
                </Text>
                <Text variant="title">{p ? rupees(p.totalPaise) : "…"}</Text>
              </View>
              <Button title={viewer.signedIn ? tr("cart.proceed") : tr("cart.signInToOrder")} size="lg" disabled={!okLines.length || priced.isFetching} onPress={proceed} style={{ minWidth: 160 }} />
            </View>
          </View>
        </>
      )}

      <Sheet open={checkoutOpen} onClose={() => setCheckoutOpen(false)}>
        {checkoutOpen && (
          <CheckoutSheet
            lines={okLines}
            totalPaise={p?.totalPaise ?? 0}
            ready={viewer.ready}
            onDone={(r) => {
              setCheckoutOpen(false);
              setResult(r);
            }}
          />
        )}
      </Sheet>

      <ConfirmDialog
        open={!!result}
        onOpenChange={(o) => !o && setResult(null)}
        title={result?.placed.length ? tr(result.placed.length === 1 ? "cart.ordersPlaced_one" : "cart.ordersPlaced_other", { count: num(result.placed.length) }) : tr("cart.couldntPlaceOrders")}
        description={result?.placed.length ? tr("cart.placedDescription") : undefined}
        cancelLabel={tr("common.close")}
        confirmLabel={result?.placed.length ? tr("cart.viewOrders") : undefined}
        onConfirm={() => {
          setResult(null);
          router.navigate("/orders");
        }}
      >
        <View style={{ gap: t.spacing.sm }}>
          {result?.placed.map((r) => (
            <View key={r.order.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.spacing.md }}>
              <Text variant="caption" color="muted" numberOfLines={1} style={{ flex: 1 }}>
                {r.order.code} · {r.order.sellerSnapshot.tradeName ?? r.order.sellerSnapshot.legalName}
              </Text>
              <Text variant="heading" selectable style={{ letterSpacing: 4 }}>
                {r.handoverCode}
              </Text>
            </View>
          ))}
          {result?.failed.map((f) => (
            <Text key={f.inventoryItemId} variant="caption" color="danger">
              {lines.find((l) => l.inventoryItemId === f.inventoryItemId)?.listing.title ?? tr("cart.itemFallback")}: {f.error}
            </Text>
          ))}
        </View>
      </ConfirmDialog>
    </SafeAreaView>
  );
}

function groupBySeller(lines: CartLine[]) {
  const m = new Map<string, { sellerId: string; sellerName: string; sellerCity: string; lines: CartLine[] }>();
  for (const l of lines) {
    const g = m.get(l.listing.sellerId) ?? { sellerId: l.listing.sellerId, sellerName: l.listing.sellerName, sellerCity: l.listing.sellerCity, lines: [] };
    g.lines.push(l);
    m.set(l.listing.sellerId, g);
  }
  return [...m.values()];
}

function PriceDetails({ p }: { p: CartPrice }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const row = (k: string, v: string, strong?: boolean) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Text variant={strong ? "label" : "body"} color={strong ? "foreground" : "muted"} style={strong ? { fontWeight: "600" } : undefined}>
        {k}
      </Text>
      <Text variant={strong ? "heading" : "body"}>{v}</Text>
    </View>
  );
  return (
    <View style={{ gap: t.spacing.sm, padding: t.spacing.lg, borderRadius: t.radius.lg, backgroundColor: t.colors.default }}>
      <Text variant="heading">{tr("cart.priceDetails")}</Text>
      {row(tr("cart.items"), rupees(p.subtotalPaise))}
      {row(tr("cart.gstEstimated"), rupees(p.gstPaise))}
      {row(tr("cart.delivery"), tr("cart.agreedWithSeller"))}
      <View style={{ height: 1, backgroundColor: t.colors.border }} />
      {row(tr("cart.grandTotal"), rupees(p.totalPaise), true)}
      <Text variant="caption" color="muted">
        {tr("cart.gstNote")}
      </Text>
    </View>
  );
}

function CheckoutSheet({ lines, totalPaise, ready, onDone }: { lines: CartLine[]; totalPaise: number; ready: boolean; onDone: (r: CheckoutResult) => void }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const [mode, setMode] = useState<"pickup" | "seller_delivery">("pickup");
  const [address, setAddress] = useState("");
  const checkout = useCheckout();
  const removeMany = useCartStore((s) => s.removeMany);

  if (!ready)
    return (
      <>
        <Text variant="heading">{tr("cart.addBusinessFirst")}</Text>
        <Text color="muted">{tr("cart.addBusinessBody")}</Text>
        <Button title={tr("cart.setUpBusiness")} size="lg" onPress={() => router.push("/onboarding")} />
      </>
    );

  async function place() {
    try {
      const r = await checkout.mutateAsync({
        lines: lines.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.quantity, fulfilmentMode: mode })),
        deliveryAddress: mode === "seller_delivery" ? address.trim() || undefined : undefined,
      });
      removeMany(r.placed.map((p) => p.inventoryItemId));
      void Haptics.notificationAsync(r.failed.length ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success);
      onDone(r);
    } catch {
      // shown inline via checkout.error
    }
  }

  return (
    <>
      <Text variant="heading">{tr("cart.howDoYouWantParts")}</Text>
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <Chip label={tr("cart.illPickUp")} selected={mode === "pickup"} onPress={() => setMode("pickup")} />
        <Chip label={tr("cart.deliverToMe")} selected={mode === "seller_delivery"} onPress={() => setMode("seller_delivery")} />
      </View>
      {mode === "seller_delivery" && (
        <>
          <Input label={tr("cart.deliveryAddressOptional")} placeholder={tr("cart.deliveryAddressPlaceholder")} value={address} onChangeText={setAddress} multiline />
          <Text variant="caption" color="muted">
            {tr("cart.nonDeliverySellersNote")}
          </Text>
        </>
      )}
      {checkout.error && (
        <Notice tone="destructive" title={tr("cart.couldntPlaceOrders")}>
          {checkout.error.message}
        </Notice>
      )}
      <Button title={tr(lines.length === 1 ? "cart.placeOrders_one" : "cart.placeOrders_other", { count: num(lines.length), total: rupees(totalPaise) })} size="lg" loading={checkout.isPending} onPress={place} />
    </>
  );
}
