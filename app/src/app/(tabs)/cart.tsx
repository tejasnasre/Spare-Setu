import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useAppTheme } from "@/theme";
import { Button, Chip, ConfirmDialog, Icon, Input, Notice, Sheet, Text } from "@/components/ui";
import { EmptyState } from "@/components/shop";
import { PartImage, QtyStepper, openListing } from "@/components/shop/catalog";
import { useCartPrice, useCheckout } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { rupees } from "@/lib/format";
import { useCartStore, type CartLine } from "@/stores";
import type { CartIssue, CartPrice, CheckoutResult } from "@/lib/types";

const issueText: Record<CartIssue, string> = {
  unavailable: "No longer listed",
  out_of_stock: "Out of stock",
  insufficient_stock: "Not enough stock",
  below_min_order: "Below minimum order",
  price_on_request: "Price on request",
};

/**
 * Cart kept on the device (guests too), grouped by seller since each seller fulfils
 * separately. Prices and stock are re-checked live; login is asked for only at Proceed.
 */
export default function Cart() {
  const t = useAppTheme();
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
        <Text variant="title">Cart</Text>
        {lines.length > 0 && (
          <Text variant="caption" color="muted">
            {lines.length} item{lines.length === 1 ? "" : "s"} from {groups.length} seller{groups.length === 1 ? "" : "s"} · each seller fulfils separately
          </Text>
        )}
      </View>

      {lines.length === 0 ? (
        <EmptyState icon="cart" title="Your cart is empty" body="Add parts from search or categories. You can browse and fill your cart without signing in." action="Explore parts" onAction={() => router.navigate("/")} />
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
                            <Pressable accessibilityLabel="Remove" hitSlop={10} onPress={() => remove(l.inventoryItemId)}>
                              <Icon name="close" size={16} color="muted" />
                            </Pressable>
                          </View>
                          <Text variant="label" style={{ fontWeight: "600" }}>
                            {rupees(unit)}
                            <Text variant="caption" color="muted">
                              {"  "}per {l.listing.unit}
                            </Text>
                          </Text>
                          {info?.issue && (
                            <Text variant="caption" color="danger" style={{ fontWeight: "600" }}>
                              {issueText[info.issue]}
                              {info.issue === "insufficient_stock" && info.listing ? ` · only ${info.listing.available} left` : ""}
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
                        Seller total incl. GST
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
              <Notice tone="warning" title="Some items can't be ordered">
                Fix or remove the items marked in red. The rest can still be ordered.
              </Notice>
            )}
          </ScrollView>

          <SafeAreaView edges={["bottom"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: t.colors.background, borderTopWidth: 1, borderTopColor: t.colors.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.md }}>
              <View style={{ flex: 1 }}>
                <Text variant="caption" color="muted">
                  Grand total
                </Text>
                <Text variant="title">{p ? rupees(p.totalPaise) : "…"}</Text>
              </View>
              <Button title={viewer.signedIn ? "Proceed" : "Sign in to order"} size="lg" disabled={!okLines.length || priced.isFetching} onPress={proceed} style={{ minWidth: 160 }} />
            </View>
          </SafeAreaView>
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
        title={result?.placed.length ? `${result.placed.length} order${result.placed.length === 1 ? "" : "s"} placed` : "Couldn't place orders"}
        description={result?.placed.length ? "Show each code to the seller when you receive the part. Codes are shown only once — note them down." : undefined}
        cancelLabel="Close"
        confirmLabel={result?.placed.length ? "View orders" : undefined}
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
              {lines.find((l) => l.inventoryItemId === f.inventoryItemId)?.listing.title ?? "Item"}: {f.error}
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
      <Text variant="heading">Price details</Text>
      {row("Items", rupees(p.subtotalPaise))}
      {row("GST (estimated)", rupees(p.gstPaise))}
      {row("Delivery", "Agreed with seller")}
      <View style={{ height: 1, backgroundColor: t.colors.border }} />
      {row("Grand total", rupees(p.totalPaise), true)}
      <Text variant="caption" color="muted">
        CGST + SGST or IGST is worked out at checkout from both GSTINs.
      </Text>
    </View>
  );
}

function CheckoutSheet({ lines, totalPaise, ready, onDone }: { lines: CartLine[]; totalPaise: number; ready: boolean; onDone: (r: CheckoutResult) => void }) {
  const t = useAppTheme();
  const [mode, setMode] = useState<"pickup" | "seller_delivery">("pickup");
  const [address, setAddress] = useState("");
  const checkout = useCheckout();
  const removeMany = useCartStore((s) => s.removeMany);

  if (!ready)
    return (
      <>
        <Text variant="heading">Add your business first</Text>
        <Text color="muted">Orders carry your GSTIN and address on the invoice. It takes a minute.</Text>
        <Button title="Set up business" size="lg" onPress={() => router.push("/onboarding")} />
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
      <Text variant="heading">How do you want the parts?</Text>
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <Chip label="I'll pick up" selected={mode === "pickup"} onPress={() => setMode("pickup")} />
        <Chip label="Deliver to me" selected={mode === "seller_delivery"} onPress={() => setMode("seller_delivery")} />
      </View>
      {mode === "seller_delivery" && (
        <>
          <Input label="Delivery address (optional)" placeholder="Defaults to your registered address" value={address} onChangeText={setAddress} multiline />
          <Text variant="caption" color="muted">
            Sellers that don&apos;t deliver will show as failed; you can order those for pickup.
          </Text>
        </>
      )}
      {checkout.error && (
        <Notice tone="destructive" title="Couldn't place orders">
          {checkout.error.message}
        </Notice>
      )}
      <Button title={`Place ${lines.length} order${lines.length === 1 ? "" : "s"} · ${rupees(totalPaise)}`} size="lg" loading={checkout.isPending} onPress={place} />
    </>
  );
}
