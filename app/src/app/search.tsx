import { useEffect, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Icon, Text } from "@/components/ui";
import { EmptyState, SectionHeader } from "@/components/shop";
import { ProductCard, RailScroll } from "@/components/shop/catalog";
import { ListingBrowser } from "@/components/shop/listing-browser";
import { useSuggest, useTrending, type ListingFilters } from "@/lib/queries";
import { useBrowseStore } from "@/stores";
import { isDevanagariLocale, useEffectiveLocale, useTranslation } from "@/lib/i18n";
import { fontFamilyForWeight } from "@/theme/fonts";

/**
 * Search is its own full screen (opened from Home): recent + trending before typing,
 * live suggestions while typing, results grid after submit. Also hosts brand/seller/
 * "view all" lists via params, so those share the same results UI.
 */
export default function Search() {
  const t = useAppTheme();
  const tr = useTranslation();
  const devanagari = isDevanagariLocale(useEffectiveLocale());
  const p = useLocalSearchParams<{ q?: string; brandId?: string; sellerId?: string; title?: string; browse?: "newest" }>();
  const scoped = !!(p.brandId || p.sellerId || p.browse);
  const [text, setText] = useState(p.q ?? "");
  const [submitted, setSubmitted] = useState<ListingFilters | null>(p.q ? { q: p.q } : scoped ? { brandId: p.brandId, sellerId: p.sellerId, sort: p.browse } : null);
  const [debounced, setDebounced] = useState("");
  const addSearch = useBrowseStore((s) => s.addSearch);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(text.trim()), 200);
    return () => clearTimeout(id);
  }, [text]);

  function run(q: string) {
    const v = q.trim();
    if (v.length < 2) return;
    setText(v);
    addSearch(v);
    setSubmitted({ q: v });
  }

  const typing = !submitted && text.trim().length >= 2;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm }}>
        <Pressable accessibilityLabel={tr("common.back")} hitSlop={12} onPress={() => router.back()}>
          <Icon name="back" />
        </Pressable>
        {scoped && !submitted?.q ? (
          <Pressable onPress={() => setSubmitted(null)} style={{ flex: 1, height: 44, justifyContent: "center" }}>
            <Text variant="heading" numberOfLines={1}>
              {p.title ?? tr("home.newInStock")}
            </Text>
          </Pressable>
        ) : (
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: t.spacing.sm, height: 44, paddingHorizontal: t.spacing.md, borderRadius: t.radius.md, backgroundColor: t.colors.fieldBackground, borderWidth: 1.5, borderColor: submitted ? "transparent" : t.colors.accent }}>
            <Icon name="search" color="muted" size={18} />
            <TextInput
              style={[t.typography.body, { flex: 1, color: t.colors.fieldForeground, fontFamily: fontFamilyForWeight("400", devanagari) }]}
              placeholder={tr("search.placeholder")}
              placeholderTextColor={t.colors.fieldPlaceholder}
              selectionColor={t.colors.accent}
              value={text}
              onChangeText={setText}
              onFocus={() => setSubmitted(null)}
              onSubmitEditing={() => run(text)}
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus={!p.q && !scoped}
            />
            {!!text && (
              <Pressable hitSlop={10} accessibilityLabel={tr("common.clear")} onPress={() => (setText(""), setSubmitted(null))}>
                <Icon name="close" color="muted" size={16} />
              </Pressable>
            )}
          </View>
        )}
        {!scoped && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("search.voiceSearchA11y")}
            hitSlop={6}
            onPress={() => router.push("/voice-search")}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: t.radius.md, backgroundColor: t.colors.fieldBackground }}
          >
            <Icon name="mic" size={20} color="muted" />
          </Pressable>
        )}
        {!scoped && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("search.photoSearchA11y")}
            hitSlop={6}
            onPress={() => router.push("/photo-search")}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: t.radius.md, backgroundColor: t.colors.fieldBackground }}
          >
            <Icon name="camera" size={20} color="muted" />
          </Pressable>
        )}
        {!scoped && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("home.scanBarcodeA11y")}
            hitSlop={6}
            onPress={() => router.push("/scan")}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: t.radius.md, backgroundColor: t.colors.fieldBackground }}
          >
            <Icon name="qr" size={20} color="muted" />
          </Pressable>
        )}
      </View>

      {submitted ? (
        <ListingBrowser
          key={JSON.stringify(submitted)}
          base={submitted}
          empty={
            <EmptyState
              icon="box"
              title={tr("search.notListedTitle")}
              body={tr("search.notListedBody")}
              action={tr("home.postRequest")}
              onAction={() => router.push({ pathname: "/request", params: { title: submitted.q ?? "" } })}
            />
          }
        />
      ) : typing ? (
        <Suggestions q={debounced} onPick={run} />
      ) : (
        <Discover onPick={run} />
      )}
    </SafeAreaView>
  );
}

function Suggestions({ q, onPick }: { q: string; onPick: (q: string) => void }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const s = useSuggest(q);
  const rows = s.data ?? [];
  return (
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Text variant="caption" color="muted" style={{ paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.sm, backgroundColor: t.colors.default }}>
        {tr("search.suggestions")}
      </Text>
      {rows.map((r) => (
        <Pressable
          key={`${r.type}-${r.id ?? r.label}`}
          onPress={() => (r.type === "category" && r.id ? router.push(`/category/${r.id}`) : r.type === "brand" && r.id ? router.push({ pathname: "/search", params: { brandId: r.id, title: r.label } }) : onPick(r.label))}
          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.spacing.md, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.md, borderBottomWidth: 1, borderBottomColor: t.colors.divider, opacity: pressed ? 0.6 : 1 })}
        >
          <Icon name={r.type === "category" ? "grid" : r.type === "brand" ? "tag" : "search"} size={16} color="muted" />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1}>{r.label}</Text>
            {r.type !== "query" && (
              <Text variant="caption" color="muted">
                {r.type === "category" ? tr("search.category") : tr("search.brand")}
              </Text>
            )}
          </View>
          <Icon name="chevron" size={14} color="muted" />
        </Pressable>
      ))}
      {!s.isFetching && rows.length === 0 && (
        <Pressable onPress={() => onPick(q)} style={{ padding: t.spacing.lg }}>
          <Text color="link">{tr("search.searchFor", { q })}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function Discover({ onPick }: { onPick: (q: string) => void }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const trending = useTrending();
  const recent = useBrowseStore((s) => s.recentSearches);
  const clear = useBrowseStore((s) => s.clearSearches);
  const viewed = useBrowseStore((s) => s.recentlyViewed);

  const pill = (label: string, icon: "clock" | "trending") => (
    <Pressable
      key={label}
      onPress={() => onPick(label)}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.spacing.xs, paddingHorizontal: t.spacing.md, height: 34, borderRadius: t.radius.full, backgroundColor: t.colors.default, borderWidth: 1, borderColor: t.colors.border, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} size={14} color="muted" />
      <Text variant="label">{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.xl }}>
      {recent.length > 0 && (
        <View style={{ gap: t.spacing.md }}>
          <SectionHeader title={tr("search.recentSearches")} action={tr("common.clear")} onAction={clear} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>{recent.map((r) => pill(r, "clock"))}</View>
        </View>
      )}
      {!!trending.data?.length && (
        <View style={{ gap: t.spacing.md }}>
          <SectionHeader title={tr("search.trendingInArea")} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>{trending.data.map((r) => pill(r, "trending"))}</View>
        </View>
      )}
      {viewed.length > 0 && (
        <View style={{ gap: t.spacing.md }}>
          <SectionHeader title={tr("home.recentlyViewed")} />
          <View style={{ marginHorizontal: -t.spacing.lg }}>
            <RailScroll>
              {viewed.slice(0, 8).map((l) => (
                <ProductCard key={l.id} listing={l} width={156} />
              ))}
            </RailScroll>
          </View>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: t.spacing.sm, alignItems: "flex-start" }}>
        <Icon name="info" size={16} color="muted" />
        <Text variant="caption" color="muted" style={{ flex: 1 }}>
          {tr("search.tip")}
        </Text>
      </View>
    </ScrollView>
  );
}
