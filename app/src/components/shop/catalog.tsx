import type { ReactNode } from "react";
import { Pressable, ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { useAppTheme } from "@/theme";
import { Button, Icon, Text, type IconName } from "@/components/ui";
import { conditionLabel, km, num, rupees } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import { useBrowseStore, useCartQuantity, useCartStore } from "@/stores";
import type { Listing } from "@/lib/types";

const categoryGlyphs: Record<string, IconName> = {
  bearings: "cat-bearings",
  "belts-pulleys": "cat-belts",
  sensors: "cat-sensors",
  valves: "cat-valves",
  pneumatics: "cat-pneumatics",
  hydraulics: "cat-hydraulics",
  "motors-drives": "cat-motors",
  "electrical-switchgear": "cat-electrical",
  "plc-automation": "cat-plc",
  "seals-gaskets": "cat-seals",
  "power-transmission": "cat-transmission",
  pumps: "cat-pumps",
  filters: "cat-filters",
  fasteners: "cat-fasteners",
  "heating-thermal": "cat-heating",
};

export const categoryIcon = (slug: string): IconName => categoryGlyphs[slug] ?? categoryGlyphs[slug.split("-")[0]!] ?? "grid";

/** Square icon tile + label. `size` is the tile edge. */
export function CategoryTile({ name, slug, count, size = 64, onPress }: { name: string; slug: string; count?: number; size?: number; onPress: () => void }) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={name} style={({ pressed }) => ({ width: size + 12, alignItems: "center", gap: t.spacing.xs, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: size, height: size, borderRadius: t.radius.lg, backgroundColor: t.colors.default, borderWidth: 1, borderColor: t.colors.border, alignItems: "center", justifyContent: "center" }}>
        <Icon name={categoryIcon(slug)} size={size * 0.42} color="accent" />
      </View>
      <Text variant="caption" numberOfLines={2} style={{ textAlign: "center", fontWeight: "500" }}>
        {name}
      </Text>
      {count !== undefined && (
        <Text variant="caption" color="muted" style={{ marginTop: -t.spacing.xs, fontSize: 11 }}>
          {tr("shop.inStockCount", { count: num(count) })}
        </Text>
      )}
    </Pressable>
  );
}

export function PartImage({ uri, size, style }: { uri: string | null | undefined; size?: number; style?: StyleProp<ViewStyle> }) {
  const t = useAppTheme();
  return (
    <View style={[{ width: size ?? "100%", aspectRatio: 1, borderRadius: t.radius.md, backgroundColor: t.colors.default, overflow: "hidden", alignItems: "center", justifyContent: "center" }, style]}>
      {uri ? <Image source={uri} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={150} recyclingKey={uri} /> : <Icon name="box" color="muted" size={28} />}
    </View>
  );
}

/** − n + . Hitting − at 1 removes the line. */
export function QtyStepper({ value, onChange, max, compact }: { value: number; onChange: (n: number) => void; max?: number; compact?: boolean }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const h = compact ? 34 : 44;
  const btn = (icon: IconName, label: string, next: number, disabled?: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        void Haptics.selectionAsync();
        onChange(next);
      }}
      style={({ pressed }) => ({ width: h, height: h, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.35 : pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} size={compact ? 16 : 18} color="foreground" />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderRadius: t.radius.md, borderWidth: 1, borderColor: t.colors.border, backgroundColor: t.colors.surface, alignSelf: "flex-start" }}>
      {btn(value <= 1 ? "trash" : "minus", value <= 1 ? tr("shop.qtyRemove") : tr("shop.qtyDecrease"), value - 1)}
      <Text variant="label" style={{ minWidth: compact ? 24 : 32, textAlign: "center", fontWeight: "600" }} accessibilityLabel={tr("shop.quantityA11y", { value: num(value) })}>
        {num(value)}
      </Text>
      {btn("plus", tr("shop.qtyIncrease"), value + 1, max !== undefined && value >= max)}
    </View>
  );
}

/** "Add" until the item is in the cart, then an inline stepper — no trip to the cart needed. */
export function AddToCart({ listing, compact }: { listing: Listing; compact?: boolean }) {
  const tr = useTranslation();
  const qty = useCartQuantity(listing.id);
  const add = useCartStore((s) => s.add);
  const setQuantity = useCartStore((s) => s.setQuantity);
  if (listing.unitPricePaise == null)
    return (
      <Button
        title={tr("shop.askPrice")}
        variant="secondary"
        size={compact ? "sm" : "md"}
        onPress={() => router.push({ pathname: "/request", params: { title: listing.title, partNumber: listing.rawPartNumber ?? "" } })}
      />
    );
  if (qty > 0) return <QtyStepper value={qty} onChange={(n) => setQuantity(listing.id, n)} max={listing.available} compact={compact} />;
  return (
    <Button
      title={tr("shop.addToCart")}
      size={compact ? "sm" : "md"}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        add(listing);
      }}
    />
  );
}

export function openListing(l: Listing) {
  useBrowseStore.getState().addViewed(l);
  router.push(`/product/${l.id}`);
}

/** Grid/rail product card: image, part number, title, price, seller, add-to-cart. */
export function ProductCard({ listing, width }: { listing: Listing; width?: number }) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <View style={{ width, flex: width ? undefined : 1, gap: t.spacing.sm }}>
      <Pressable onPress={() => openListing(listing)} style={({ pressed }) => ({ gap: t.spacing.xs, opacity: pressed ? 0.8 : 1 })} accessibilityRole="button" accessibilityLabel={listing.title}>
        <View>
          <PartImage uri={listing.thumbUrl} />
          {listing.condition !== "new" && (
            <View style={{ position: "absolute", top: t.spacing.xs, left: t.spacing.xs, backgroundColor: t.colors.warning, borderRadius: t.radius.sm, paddingHorizontal: t.spacing.xs, paddingVertical: 1 }}>
              <Text variant="caption" color="warningForeground" style={{ fontSize: 10, fontWeight: "600" }}>
                {conditionLabel(listing.condition)}
              </Text>
            </View>
          )}
        </View>
        {/* Always reserve the part-number line (one caption row) so cards
            without a part number keep the same height and the Add-to-cart
            buttons line up across the rail. */}
        <Text variant="caption" color="muted" numberOfLines={1} style={{ fontVariant: ["tabular-nums"], minHeight: 16 }}>
          {listing.rawPartNumber ?? ""}
        </Text>
        <Text variant="label" numberOfLines={2} style={{ minHeight: 40 }}>
          {listing.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: t.spacing.xs }}>
          <Text variant="heading">{rupees(listing.unitPricePaise)}</Text>
          {listing.unitPricePaise != null && (
            <Text variant="caption" color="muted">
              {tr("shop.plusGst")}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xxs }}>
          {listing.sellerVerified && <Icon name="verified" size={12} color="accent" />}
          <Text variant="caption" color="muted" numberOfLines={1} style={{ flex: 1 }}>
            {listing.sellerName}
            {listing.distanceKm != null ? ` · ${km(listing.distanceKm)}` : ""}
          </Text>
        </View>
      </Pressable>
      <AddToCart listing={listing} compact />
    </View>
  );
}

/** Horizontal scroller of product cards (home sections, similar items). */
export function ProductRail({ items }: { items: Listing[] }) {
  return (
    <RailScroll>
      {items.map((l) => (
        <ProductCard key={l.id} listing={l} width={156} />
      ))}
    </RailScroll>
  );
}

export function RailScroll({ children, gap }: { children: ReactNode; gap?: number }) {
  const t = useAppTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: t.spacing.lg, gap: gap ?? t.spacing.md }}>
      {children}
    </ScrollView>
  );
}

/** Shown in place of screens that need an account, so guests know why and can continue. */
export function SignInPrompt({ icon = "account", title, body }: { icon?: IconName; title: string; body: string }) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: t.spacing.md, padding: t.spacing.xl }}>
      <View style={{ width: 72, height: 72, borderRadius: t.radius.full, backgroundColor: t.colors.default, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={32} color="accent" />
      </View>
      <Text variant="heading" style={{ textAlign: "center" }}>
        {title}
      </Text>
      <Text color="muted" style={{ textAlign: "center" }}>
        {body}
      </Text>
      <Button title={tr("shop.signIn")} size="lg" style={{ alignSelf: "stretch", marginTop: t.spacing.sm }} onPress={() => router.push("/sign-in")} />
      <Button title={tr("shop.keepBrowsing")} variant="ghost" onPress={() => router.navigate("/")} />
    </View>
  );
}
