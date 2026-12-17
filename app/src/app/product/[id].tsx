import { useEffect, useState } from "react";
import Animated, { interpolate, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Modal, Pressable, ScrollView, Share, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Badge, Button, Icon, PartQr, Screen, Text, VerifiedBadge } from "@/components/ui";
import { ErrorBox, Loading, SectionHeader } from "@/components/shop";
import { AddToCart, PartImage, ProductRail, openListing } from "@/components/shop/catalog";
import { productDeepLink } from "@/lib/barcode";
import { useItem } from "@/lib/queries";
import { ago, conditionLabel, km, label, num, rupees, sellerTypeLabel, qty, unitLabel } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import { useBrowseStore, useCartQuantity } from "@/stores";
import type { ItemDetail, Listing } from "@/lib/types";

function toListing(d: ItemDetail): Listing {
  const { item, seller } = d;
  return {
    id: item.id,
    title: item.title,
    rawPartNumber: item.rawPartNumber,
    brandName: item.brandName,
    categoryId: item.category?.id ?? null,
    condition: item.condition,
    available: item.available,
    unit: item.unit,
    unitPricePaise: item.unitPricePaise,
    gstRatePercent: item.gstRatePercent,
    minOrderQuantity: item.minOrderQuantity,
    thumbUrl: item.media[0]?.url ?? null,
    sellerId: seller?.id ?? "",
    sellerName: seller?.name ?? "",
    sellerCity: seller?.city ?? "",
    sellerType: seller?.businessType ?? "dealer",
    sellerVerified: seller?.verificationStatus === "verified",
    sellerRating: seller ? String(seller.rating.avg) : null,
    distanceKm: null,
    createdAt: item.lastConfirmedAt,
  };
}

export default function Product() {
  const t = useAppTheme();
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const place = useBrowseStore((s) => s.place);
  const q = useItem(id, place);
  const inCart = useCartQuantity(id);
  const { width } = useWindowDimensions();
  // The gallery is a square stage; fade the bar in over the last 48pt before it scrolls under the bar.
  const navigation = useNavigation();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const barEnd = width - insets.top - 56;
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [barEnd - 48, barEnd], [0, 1], "clamp") }));
  // The gallery runs under the status bar. Over the square photo stage (usually a white
  // image backdrop) dark icons stay legible; once the themed bar covers it, icons follow
  // the colour scheme again.
  const [barShown, setBarShown] = useState(false);
  useAnimatedReaction(
    () => scrollY.value >= barEnd - 48,
    (shown, prev) => {
      if (shown !== prev) runOnJS(setBarShown)(shown);
    },
  );
  const statusBarStyle = barShown ? (t.scheme === "dark" ? "light" : "dark") : "dark";
  useEffect(() => {
    navigation.setOptions({ statusBarStyle });
  }, [navigation, statusBarStyle]);

  if (q.isPending)
    return (
      <Screen style={{ alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </Screen>
    );
  if (q.error)
    return (
      <Screen>
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
  const d = q.data;
  const { item, seller, catalogPart } = d;
  const listing = toListing(d);
  const gst = Number(item.gstRatePercent);
  const circleButton = {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: t.colors.background,
    borderWidth: 1,
    borderColor: t.colors.border,
  };
  const link = productDeepLink(item.id);
  const shareMessage = `${tr("product.shareMessage", { title: item.title, partNumber: item.rawPartNumber ?? "", price: rupees(item.unitPricePaise) })}\n${link}`;

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      {/* Status bar stays transparent over the screen background; icons follow the colour scheme. */}
      {/* In-app floating bar over the gallery, inset below the status bar (no native header). */}
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 10,
          paddingTop: insets.top + t.spacing.xs,
          paddingHorizontal: t.spacing.lg,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: t.spacing.md,
          paddingBottom: t.spacing.xs,
        }}
      >
        {/* Solid bar + title once the photo has scrolled away, so text never runs under the buttons. */}
        <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.colors.background, borderBottomWidth: 1, borderBottomColor: t.colors.border }, barStyle]} />
        <Pressable accessibilityLabel={tr("product.backA11y")} hitSlop={10} onPress={() => router.back()} style={circleButton}>
          <Icon name="back" size={20} />
        </Pressable>
        <Animated.View pointerEvents="none" style={[{ flex: 1 }, barStyle]}>
          <Text variant="label" numberOfLines={1} style={{ fontWeight: "600" }}>
            {item.rawPartNumber ?? item.title}
          </Text>
        </Animated.View>
        <Pressable
          accessibilityLabel={tr("product.shareA11y")}
          hitSlop={10}
          onPress={() => void Share.share({ message: shareMessage })}
          style={circleButton}
        >
          <Icon name="share" size={20} />
        </Pressable>
      </View>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: 120 }}>
        <Gallery media={item.media} />

        <View style={{ padding: t.spacing.lg, gap: t.spacing.md }}>
          <View style={{ gap: t.spacing.xs }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
              <View style={{ flex: 1, flexDirection: "row", gap: t.spacing.sm, flexWrap: "wrap" }}>
                <Badge label={conditionLabel(item.condition)} tone={item.condition === "new" ? "success" : "warning"} />
                {item.brandName && <Badge label={item.brandName} />}
              </View>
              {/* Anyone, signed in or not, can show the product QR and let someone scan it open here. */}
              <PartQr compact value={link} label={tr("product.showQr")} shareMessage={shareMessage} />
            </View>
            {item.rawPartNumber && (
              <Text variant="heading" selectable style={{ fontVariant: ["tabular-nums"] }}>
                {item.rawPartNumber}
              </Text>
            )}
            <Text variant="body">{item.title}</Text>
          </View>

          <View style={{ gap: t.spacing.xxs }}>
            <Text variant="display">{rupees(item.unitPricePaise)}</Text>
            {item.unitPricePaise != null && (
              <Text variant="caption" color="muted">
                {tr("product.perUnitGst", { unit: unitLabel(item.unit), rate: num(gst), gst: rupees(Math.round((item.unitPricePaise * gst) / 100)) })}
              </Text>
            )}
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
            {item.hsnCode && <Fact k={tr("product.hsn")} v={item.hsnCode} />}
            <Fact k={tr("product.gst")} v={`${num(gst)}%`} />
            <Fact k={tr("product.inStock")} v={qty(item.available, item.unit)} tone={item.available <= 2 ? "warning" : undefined} />
            {item.minOrderQuantity > 1 && <Fact k={tr("product.minOrder")} v={num(item.minOrderQuantity)} />}
          </View>
          <Text variant="caption" color="muted">
            {tr("product.stockConfirmed", { ago: ago(item.lastConfirmedAt) })}
          </Text>
        </View>

        {seller && (
          <Section title={tr("product.soldBy")}>
            <View style={{ padding: t.spacing.md, borderRadius: t.radius.lg, borderWidth: 1, borderColor: t.colors.border, gap: t.spacing.sm }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
                <View style={{ width: 40, height: 40, borderRadius: t.radius.md, backgroundColor: t.colors.default, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="store" color="accent" />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
                    <Text variant="label" numberOfLines={1} style={{ flexShrink: 1, fontWeight: "600" }}>
                      {seller.name}
                    </Text>
                    {seller.verificationStatus === "verified" && <VerifiedBadge size={16} />}
                  </View>
                  <Text variant="caption" color="muted">
                    {sellerTypeLabel(seller.businessType)} · {seller.city}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: t.spacing.lg }}>
                <Stat v={seller.rating.count ? `★ ${seller.rating.avg.toFixed(1)}` : tr("product.newSeller")} k={seller.rating.count ? tr("product.ratingsCount", { count: num(seller.rating.count) }) : tr("product.noRatingsYet")} />
                <Stat v={num(seller.ordersCompleted)} k={tr("product.ordersDone")} />
                <Stat v={seller.offersDelivery ? tr("product.deliveryRadiusValue", { radius: seller.deliveryRadiusKm != null ? num(seller.deliveryRadiusKm) : "–" }) : tr("product.pickupOnly")} k={seller.offersDelivery ? tr("product.deliversWithin") : tr("product.only")} />
              </View>
              <Button title={tr("product.moreFromSeller")} variant="secondary" size="sm" onPress={() => router.push({ pathname: "/search", params: { sellerId: seller.id, title: seller.name } })} />
            </View>
          </Section>
        )}

        {d.otherSellers.length > 0 && (
          <Section title={tr(d.otherSellers.length === 1 ? "product.samePartFrom_one" : "product.samePartFrom_other", { count: num(d.otherSellers.length) })}>
            <View style={{ borderRadius: t.radius.lg, borderWidth: 1, borderColor: t.colors.border, overflow: "hidden" }}>
              {d.otherSellers.map((o, i) => (
                <Pressable
                  key={o.id}
                  onPress={() => openListing(o)}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.spacing.md, padding: t.spacing.md, borderTopWidth: i ? 1 : 0, borderTopColor: t.colors.divider, opacity: pressed ? 0.6 : 1 })}
                >
                  <PartImage uri={o.thumbUrl} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text variant="label" numberOfLines={1}>
                      {o.sellerName}
                    </Text>
                    <Text variant="caption" color="muted" numberOfLines={1}>
                      {[o.rawPartNumber, o.brandName, conditionLabel(o.condition), o.distanceKm != null && km(o.distanceKm)].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <Text variant="label" style={{ fontWeight: "600" }}>
                    {rupees(o.unitPricePaise)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Section>
        )}

        {(catalogPart?.specs || item.description || catalogPart?.aliases.length) && (
          <Section title={tr("product.specification")}>
            <View style={{ gap: t.spacing.sm }}>
              {item.description && <Text>{item.description}</Text>}
              {catalogPart && <Row k={tr("product.catalogName")} v={catalogPart.name} />}
              {Object.entries(catalogPart?.specs ?? {}).map(([k, v]) => (
                <Row key={k} k={label(k.replace(/([A-Z])/g, " $1").toLowerCase())} v={String(v)} />
              ))}
              {!!catalogPart?.aliases.length && <Row k={tr("product.alsoKnownAs")} v={catalogPart.aliases.map((a) => a.alias).join(", ")} />}
              {item.category && <Row k={tr("product.category")} v={item.category.name} />}
            </View>
          </Section>
        )}

        {d.similar.length > 0 && (
          <Section title={tr("product.similarParts")} flush>
            <ProductRail items={d.similar} />
          </Section>
        )}
      </Animated.ScrollView>

      {/* Sticky buy bar */}
      <SafeAreaView edges={["bottom"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: t.colors.background, borderTopWidth: 1, borderTopColor: t.colors.border }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md, paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.md, paddingBottom: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <AddToCart listing={listing} />
          </View>
          {inCart > 0 && <Button title={tr("product.goToCart")} variant="secondary" onPress={() => router.navigate("/cart")} />}
        </View>
      </SafeAreaView>
    </View>
  );
}

/**
 * Photo carousel on a fixed square white stage (Amazon-style product gallery).
 * Every slide shares the same stage, so swiping between photos of different
 * dimensions never shifts the content below. Photos are `contain`-fitted and
 * centered — white space fills top/bottom (or sides), the photo stays as large
 * as possible, and nothing is cropped or distorted. Tapping a photo opens it
 * full-screen.
 */
function Gallery({ media }: { media: ItemDetail["item"]["media"] }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const slides = media.filter((m, i, arr) => m.url && arr.findIndex((x) => x.id === m.id) === i);
  const stageHeight = width;

  if (!slides.length)
    return (
      <View style={{ width, height: stageHeight, backgroundColor: t.colors.background, alignItems: "center", justifyContent: "center" }}>
        <Icon name="box" color="muted" size={40} />
      </View>
    );

  const current = Math.min(index, slides.length - 1);

  return (
    <View style={{ height: stageHeight, backgroundColor: t.colors.background }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={(e) => {
          const next = Math.round(e.nativeEvent.contentOffset.x / width);
          if (next !== index && next >= 0 && next < slides.length) setIndex(next);
        }}
        scrollEventThrottle={16}
        contentContainerStyle={{ height: stageHeight }}
      >
        {slides.map((m, i) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            accessibilityLabel={tr("product.viewPhotoA11y", { current: num(i + 1), total: num(slides.length) })}
            style={{ width, height: stageHeight }}
            onPress={() => {
              setIndex(i);
              setViewerOpen(true);
            }}
          >
            <Image
              source={{ uri: m.url }}
              accessibilityLabel={tr("product.photoA11y", { current: num(i + 1), total: num(slides.length) })}
              style={{ width: "100%", height: "100%" }}
              contentFit="contain"
              transition={200}
              recyclingKey={m.id}
            />
          </Pressable>
        ))}
      </ScrollView>
      {slides.length > 1 && (
        <>
          <View
            pointerEvents="none"
            style={{ position: "absolute", bottom: t.spacing.sm, alignSelf: "center", flexDirection: "row", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: t.colors.default }}
          >
            {slides.map((m, i) => (
              <View key={m.id} style={{ width: i === current ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === current ? t.colors.accent : t.colors.border }} />
            ))}
          </View>
          <View
            pointerEvents="none"
            style={{ position: "absolute", bottom: t.spacing.sm, right: t.spacing.md, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: t.colors.default }}
          >
            <Text variant="caption" style={{ fontVariant: ["tabular-nums"] }}>
              {tr("product.photoCounter", { current: num(current + 1), total: num(slides.length) })}
            </Text>
          </View>
        </>
      )}
      <Modal visible={viewerOpen} animationType="fade" statusBarTranslucent onRequestClose={() => setViewerOpen(false)}>
        <View style={{ flex: 1, backgroundColor: t.colors.background }}>
          {viewerOpen ? <StatusBar style={t.scheme === "dark" ? "light" : "dark"} animated /> : null}
          <View style={{ paddingTop: insets.top + t.spacing.sm, paddingHorizontal: t.spacing.lg, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text variant="label" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
              {slides.length > 1 ? tr("product.photoCounter", { current: num(current + 1), total: num(slides.length) }) : ""}
            </Text>
            <Pressable
              accessibilityLabel={tr("product.closePhotoViewerA11y")}
              hitSlop={10}
              onPress={() => setViewerOpen(false)}
              style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border }}
            >
              <Icon name="close" size={20} />
            </Pressable>
          </View>
          <View style={{ flex: 1 }}>
            <Image
              source={{ uri: slides[current].url }}
              accessibilityLabel={tr("product.photoA11y", { current: num(current + 1), total: num(slides.length) })}
              style={{ width: "100%", height: "100%" }}
              contentFit="contain"
              transition={150}
              recyclingKey={slides[current].id}
            />
          </View>
          {slides.length > 1 && (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: t.spacing.lg, paddingBottom: insets.bottom + t.spacing.md, paddingTop: t.spacing.sm }}>
              <Button title={tr("product.previous")} variant="secondary" size="sm" disabled={current === 0} onPress={() => setIndex(current - 1)} />
              <Button title={tr("product.next")} variant="secondary" size="sm" disabled={current === slides.length - 1} onPress={() => setIndex(current + 1)} />
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

function Section({ title, children, flush }: { title: string; children: React.ReactNode; flush?: boolean }) {
  const t = useAppTheme();
  return (
    <View style={{ paddingTop: t.spacing.lg, paddingBottom: t.spacing.sm, gap: t.spacing.md, borderTopWidth: 8, borderTopColor: t.colors.default }}>
      <View style={{ paddingHorizontal: t.spacing.lg }}>
        <SectionHeader title={title} />
      </View>
      <View style={{ paddingHorizontal: flush ? 0 : t.spacing.lg }}>{children}</View>
    </View>
  );
}

function Fact({ k, v, tone }: { k: string; v: string; tone?: "warning" }) {
  const t = useAppTheme();
  return (
    <View style={{ flexDirection: "row", gap: t.spacing.xs, paddingHorizontal: t.spacing.sm, paddingVertical: t.spacing.xs, borderRadius: t.radius.sm, borderWidth: 1, borderColor: tone ? t.colors.warning : t.colors.border }}>
      <Text variant="caption" color="muted">
        {k}
      </Text>
      <Text variant="caption" style={{ fontWeight: "600" }}>
        {v}
      </Text>
    </View>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  const t = useAppTheme();
  return (
    <View style={{ flexDirection: "row", gap: t.spacing.md }}>
      <Text variant="label" color="muted" style={{ width: 120 }}>
        {k}
      </Text>
      <Text variant="label" style={{ flex: 1, fontWeight: "600" }}>
        {v}
      </Text>
    </View>
  );
}

function Stat({ v, k }: { v: string; k: string }) {
  return (
    <View>
      <Text variant="label" style={{ fontWeight: "600" }}>
        {v}
      </Text>
      <Text variant="caption" color="muted">
        {k}
      </Text>
    </View>
  );
}
