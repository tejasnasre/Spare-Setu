import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Avatar, GrainFill, Icon, Text, type IconName } from "@/components/ui";
import { SectionHeader } from "@/components/shop";
import { SearchHint } from "@/components/shop/search-hint";
import { CategoryTile, ProductCard, ProductRail, RailScroll } from "@/components/shop/catalog";
import { useBrowseCategories, useDashboard, useFeatured, useUnreadNotifications } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { getAreaLabel, getCurrentLocation, requestLocationPermission } from "@/lib/location";
import { initials, num } from "@/lib/format";
import { translate, useTranslation } from "@/lib/i18n";
import { useBrowseStore } from "@/stores";

/**
 * Store-style home that works signed out: search, location, category rail, the
 * "machine down" request CTA, then shelves of stock. Everything is ≤ 2 taps away.
 */
export default function Home() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const featured = useFeatured();
  const cats = useBrowseCategories();
  const dash = useDashboard(viewer.ready);
  const unread = useUnreadNotifications(viewer.signedIn);
  const viewed = useBrowseStore((s) => s.recentlyViewed);

  const refresh = () => void Promise.all([featured.refetch(), cats.refetch(), viewer.ready ? dash.refetch() : null]);
  const stockedCats = (cats.data ?? []).filter((c) => c.itemCount > 0);
  /** Sellers get the inbox/stock widgets; buyer-only businesses (acceptsRequests off) keep the storefront. */
  const seller = !!viewer.business && viewer.business.acceptsRequests !== false;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.sm, paddingBottom: t.spacing.sm, gap: t.spacing.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Text variant="title">Spare Setu</Text>
            <Text variant="caption" color="muted" numberOfLines={1}>
              {viewer.business ? tr("home.buyingAs", { name: viewer.business.name }) : tr("home.tagline")}
            </Text>
          </View>
          {viewer.signedIn && (
            <Pressable accessibilityLabel={unread > 0 ? tr("home.notificationsUnreadA11y", { count: num(unread) }) : tr("home.notificationsA11y")} hitSlop={10} onPress={() => router.push("/notifications")} style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
              <Icon name="bell" size={24} />
              {unread > 0 && (
                <View style={{ position: "absolute", top: 2, right: 0, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.danger }}>
                  <Text variant="caption" color="dangerForeground" style={{ fontWeight: "700", fontSize: 10, lineHeight: 13 }}>
                    {unread > 99 ? "99+" : unread}
                  </Text>
                </View>
              )}
            </Pressable>
          )}
          <Pressable accessibilityLabel={tr("home.accountA11y")} hitSlop={10} onPress={() => router.push("/account")}>
            {viewer.signedIn ? (
              <Avatar size={36}>
                <Avatar.Fallback>
                  <Text variant="caption" style={{ fontWeight: "600" }}>
                    {initials(viewer.business?.name ?? viewer.user?.name)}
                  </Text>
                </Avatar.Fallback>
              </Avatar>
            ) : (
              <Icon name="account" size={30} />
            )}
          </Pressable>
        </View>
        {/* Search + three quick-input boxes (voice, barcode, photo search). Kept at 42pt so all four fit
            on a 360dp phone and the field still shows a full hint. */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Pressable
            accessibilityRole="search"
            accessibilityLabel={tr("home.searchHint")}
            onPress={() => router.push("/search")}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: t.spacing.sm, height: QUICK_BOX, paddingHorizontal: t.spacing.md, borderRadius: t.radius.md, backgroundColor: t.colors.fieldBackground }}
          >
            <Icon name="search" color="muted" size={18} />
            <SearchHint />
          </Pressable>
          <QuickBox icon="mic" label={tr("search.voiceSearchA11y")} onPress={() => router.push("/voice-search")} />
          <QuickBox icon="qr" label={tr("home.scanBarcodeA11y")} onPress={() => router.push("/scan")} />
          <QuickBox icon="camera" label={tr("search.photoSearchA11y")} onPress={() => router.push("/photo-search")} />
        </View>
        <LocationRow />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: t.spacing["2xl"], gap: t.spacing.xl }}
        refreshControl={<RefreshControl refreshing={featured.isRefetching} onRefresh={refresh} tintColor={t.colors.accent} />}
      >
        {/* Category rail */}
        {stockedCats.length > 0 && (
          <RailScroll gap={t.spacing.sm}>
            {stockedCats.map((c) => (
              <CategoryTile key={c.id} name={c.name} slug={c.slug} size={60} onPress={() => router.push(`/category/${c.id}`)} />
            ))}
          </RailScroll>
        )}

        <View style={{ paddingHorizontal: t.spacing.lg, gap: t.spacing.xl }}>
          {/* Our "banner": the urgent-request promise, not an ad */}
          <Pressable onPress={() => router.push({ pathname: "/request", params: { urgency: "line_down" } })}>
            <View style={{ backgroundColor: t.colors.accent, borderRadius: t.radius.lg, overflow: "hidden", padding: t.spacing.lg, gap: t.spacing.xs }}>
              <GrainFill />
              <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
                <Icon name="bolt" color="accentForeground" size={18} />
                <Text variant="label" color="accentForeground">
                  {tr("home.machineDown")}
                </Text>
              </View>
              <Text variant="title" color="accentForeground">
                {tr("home.offersInMinutes")}
              </Text>
              <Text color="accentForeground">{tr("home.tellUsPart")}</Text>
            </View>
          </Pressable>

          {viewer.ready && dash.data && <BuyerStrip openRequests={dash.data.buyer.openRequests} offers={dash.data.buyer.awaitingDecision} orders={dash.data.buyer.activeOrders} />}

          {seller && viewer.ready && dash.data && (
            <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/inbox")}
                style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: t.spacing.sm, padding: t.spacing.md, borderRadius: t.radius.lg, backgroundColor: t.colors.default }}
              >
                <Icon name="bell" size={20} color="accent" />
                <View style={{ flex: 1 }}>
                  <Text variant="label">{dash.data.seller.newRequests > 0 ? tr(dash.data.seller.newRequests === 1 ? "home.newRequests_one" : "home.newRequests_other", { count: num(dash.data.seller.newRequests) }) : tr("home.requestsForYou")}</Text>
                  <Text variant="caption" color="muted">
                    {tr("home.sellToNearbyBuyers")}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/stock")}
                style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: t.spacing.sm, padding: t.spacing.md, borderRadius: t.radius.lg, backgroundColor: t.colors.default }}
              >
                <Icon name="box" size={20} color="accent" />
                <View style={{ flex: 1 }}>
                  <Text variant="label">{tr("home.myStock")}</Text>
                  <Text variant="caption" color="muted">
                    {tr("home.stockSummary", { active: num(dash.data.seller.activeListings), stale: num(dash.data.seller.staleListings) })}
                  </Text>
                </View>
              </Pressable>
            </View>
          )}

          {viewed.length > 0 && (
            <Shelf title={tr("home.recentlyViewed")}>
              <RailScroll>
                {viewed.slice(0, 8).map((l) => (
                  <ProductCard key={l.id} listing={l} width={156} />
                ))}
              </RailScroll>
            </Shelf>
          )}

          {featured.isPending && <ActivityIndicator color={t.colors.accent} />}

          {!!featured.data?.newArrivals.length && (
            <Shelf title={tr("home.newInStock")} action={tr("home.viewAll")} onAction={() => router.push({ pathname: "/search", params: { browse: "newest" } })}>
              <ProductRail items={featured.data.newArrivals} />
            </Shelf>
          )}

          <Promises />

          {!!featured.data?.surplusDeals.length && (
            <Shelf title={tr("home.surplusRefurbished")} subtitle={tr("home.surplusSubtitle")}>
              <ProductRail items={featured.data.surplusDeals} />
            </Shelf>
          )}

          {!!featured.data?.popularBrands.length && (
            <View style={{ gap: t.spacing.md }}>
              <SectionHeader title={tr("home.popularBrands")} />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
                {featured.data.popularBrands.map((b) => (
                  <Pressable
                    key={b.id}
                    onPress={() => router.push({ pathname: "/search", params: { brandId: b.id, title: b.name } })}
                    style={({ pressed }) => ({ paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.md, borderWidth: 1, borderColor: t.colors.border, backgroundColor: t.colors.surface, opacity: pressed ? 0.7 : 1 })}
                  >
                    <Text variant="label" style={{ fontWeight: "600" }}>
                      {b.name}
                    </Text>
                    <Text variant="caption" color="muted">
                      {tr("home.listedCount", { count: num(b.listingCount) })}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {!!featured.data?.topSellers.length && (
            <Shelf title={tr("home.trustedSellersNearby")}>
              <RailScroll>
                {featured.data.topSellers.map((s) => (
                  <Pressable
                    key={s.id}
                    onPress={() => router.push({ pathname: "/search", params: { sellerId: s.id, title: s.name } })}
                    style={({ pressed }) => ({ width: 200, padding: t.spacing.md, gap: t.spacing.xs, borderRadius: t.radius.lg, borderWidth: 1, borderColor: t.colors.border, backgroundColor: t.colors.surface, opacity: pressed ? 0.7 : 1 })}
                  >
                    <View style={{ width: 40, height: 40, borderRadius: t.radius.md, backgroundColor: t.colors.default, alignItems: "center", justifyContent: "center", marginBottom: t.spacing.xxs }}>
                      <Text variant="label" color="accent" style={{ fontWeight: "700" }}>
                        {initials(s.name)}
                      </Text>
                    </View>
                    {/* Tick inline after the last word (Lucide is a font glyph, so it nests in Text). Static icon, not the shine: this is a rail. */}
                    <Text variant="label" numberOfLines={2} style={{ fontWeight: "600", minHeight: 40 }}>
                      {s.name}{" "}
                      <Icon name="verified" size={14} color="accent" />
                    </Text>
                    <Text variant="caption" color="muted" numberOfLines={1}>
                      {tr("home.sellerLine", { city: s.city ?? "", rating: Number(s.ratingAvg ?? 0).toFixed(1), count: num(s.listingCount) })}
                    </Text>
                  </Pressable>
                ))}
              </RailScroll>
            </Shelf>
          )}

          {/* Didn't find it → request, the marketplace's fallback */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md, padding: t.spacing.lg, borderRadius: t.radius.lg, borderWidth: 1, borderColor: t.colors.border }}>
            <Icon name="question" size={36} color="accent" />
            <View style={{ flex: 1, gap: t.spacing.sm }}>
              <Text variant="label">{tr("home.didntFind")}</Text>
              <Pressable onPress={() => router.push("/request")} style={({ pressed }) => ({ alignSelf: "flex-start", paddingVertical: t.spacing.sm, paddingHorizontal: t.spacing.md, borderRadius: t.radius.md, borderWidth: 1.5, borderColor: t.colors.accent, opacity: pressed ? 0.7 : 1 })}>
                <Text variant="label" color="accent" style={{ fontWeight: "600" }}>
                  {tr("home.postRequest")}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Shelf({ title, subtitle, action, onAction, children }: { title: string; subtitle?: string; action?: string; onAction?: () => void; children: React.ReactNode }) {
  const t = useAppTheme();
  return (
    <View style={{ gap: t.spacing.md }}>
      <View style={{ gap: t.spacing.xxs }}>
        <SectionHeader title={title} action={action} onAction={onAction} />
        {subtitle && (
          <Text variant="caption" color="muted">
            {subtitle}
          </Text>
        )}
      </View>
      <View style={{ marginHorizontal: -t.spacing.lg }}>{children}</View>
    </View>
  );
}

function Promises() {
  const t = useAppTheme();
  const tr = useTranslation();
  const items: { icon: IconName; label: string }[] = [
    { icon: "shield", label: tr("home.kybVerified") },
    { icon: "pin", label: tr("home.pickupNearby") },
    { icon: "receipt", label: tr("home.gstInvoice") },
  ];
  return (
    <View style={{ flexDirection: "row", backgroundColor: t.colors.default, borderRadius: t.radius.lg, paddingVertical: t.spacing.md }}>
      {items.map((i) => (
        <View key={i.label} style={{ flex: 1, alignItems: "center", gap: t.spacing.xs, paddingHorizontal: t.spacing.xs }}>
          <Icon name={i.icon} size={22} color="accent" />
          <Text variant="caption" style={{ textAlign: "center", fontWeight: "500" }}>
            {i.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function BuyerStrip({ openRequests, offers, orders }: { openRequests: number; offers: number; orders: number }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const stats = [
    { label: tr("account.openRequests"), value: openRequests },
    { label: tr("account.offersWaiting"), value: offers },
    { label: tr("account.activeOrders"), value: orders },
  ];
  return (
    <Pressable onPress={() => router.push("/orders")} style={{ flexDirection: "row", gap: t.spacing.sm }}>
      {stats.map((s) => (
        <View key={s.label} style={{ flex: 1, padding: t.spacing.md, borderRadius: t.radius.lg, borderWidth: 1, borderColor: t.colors.border, gap: t.spacing.xxs }}>
          <Text variant="title">{num(s.value)}</Text>
          <Text variant="caption" color="muted">
            {s.label}
          </Text>
        </View>
      ))}
    </Pressable>
  );
}

/** "Showing distance from Hingna, Nagpur" — sets lat/lng for distance and nearest-first sorting. */
function LocationRow() {
  const t = useAppTheme();
  const tr = useTranslation();
  const place = useBrowseStore((s) => s.place);
  const setPlace = useBrowseStore((s) => s.setPlace);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);

  // Places saved before we resolved area names show the generic "Current location"; upgrade them silently.
  useEffect(() => {
    if (!place || place.label !== translate("common.currentLocation")) return;
    let active = true;
    getAreaLabel(place.lat, place.lng).then((area) => {
      if (active && area) setPlace({ ...place, label: area });
    });
    return () => {
      active = false;
    };
  }, [place, setPlace]);

  async function locate() {
    setBusy(true);
    try {
      if (!(await requestLocationPermission())) return setDenied(true);
      const loc = await getCurrentLocation();
      const { latitude: lat, longitude: lng } = loc.coords;
      setDenied(false);
      // Show the distance straight away, then swap in the area name when geocoding resolves.
      setPlace({ lat, lng, label: translate("common.currentLocation") });
      const area = await getAreaLabel(lat, lng);
      if (area) setPlace({ lat, lng, label: area });
    } catch {
      setDenied(true);
    } finally {
      setBusy(false);
    }
  }

  const text = busy
    ? tr("home.locating")
    : place
      ? tr("home.showingDistanceFrom", { place: place.label })
      : denied
        ? tr("home.locationOffTapToRetry")
        : tr("home.useMyLocation");

  return (
    <Pressable accessibilityRole="button" onPress={locate} disabled={busy} style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
      <Icon name="pin" size={16} color="accent" />
      <Text variant="label" color={place ? "foreground" : "accent"} style={{ flex: 1 }} numberOfLines={1}>
        {text}
      </Text>
      {busy ? <ActivityIndicator size="small" color={t.colors.accent} /> : <Icon name="chevron" size={14} color="muted" />}
    </Pressable>
  );
}

const QUICK_BOX = 42;

function QuickBox({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ width: QUICK_BOX, height: QUICK_BOX, alignItems: "center", justifyContent: "center", borderRadius: t.radius.md, backgroundColor: t.colors.fieldBackground, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={20} color="muted" />
    </Pressable>
  );
}
