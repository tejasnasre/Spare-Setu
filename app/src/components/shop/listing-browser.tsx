import { useState, type ReactElement } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { LegendList } from "@legendapp/list/react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Button, Icon, Text } from "@/components/ui";
import { useBrowseBrands, useListings, type ListingFilters } from "@/lib/queries";
import { conditionLabels } from "@/lib/format";
import { useBrowseStore } from "@/stores";
import type { Condition, SellerType, Sort } from "@/lib/types";
import { ProductCard } from "./catalog";
import { EmptyState, ErrorBox, Loading } from "./index";

type Refine = Pick<ListingFilters, "sort" | "condition" | "sellerType" | "brandId" | "verifiedOnly" | "priceMaxPaise">;

const sortLabels: Record<Sort, string> = {
  relevance: "Best match",
  nearest: "Nearest first",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  newest: "Newest first",
};
const sellerTypeLabels: Record<SellerType, string> = { dealer: "Dealer", distributor: "Distributor", manufacturer: "Factory surplus", repair_shop: "Repair shop" };
const priceCaps = [50_000, 200_000, 1_000_000, 5_000_000];

const activeCount = (r: Refine) => [r.condition, r.sellerType, r.brandId, r.verifiedOnly, r.priceMaxPaise].filter(Boolean).length;

/**
 * Two-column results grid with a sticky Sort | Filter bar, shared by category, brand and
 * search results. `base` is the fixed scope (query, category); refinements live here.
 */
export function ListingBrowser({ base, header, empty }: { base: ListingFilters; header?: ReactElement; empty?: ReactElement }) {
  const t = useAppTheme();
  const place = useBrowseStore((s) => s.place);
  const [refine, setRefine] = useState<Refine>({});
  const [panel, setPanel] = useState<null | "sort" | "filter">(null);
  const q = useListings({ ...base, ...refine, lat: place?.lat, lng: place?.lng });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.total;
  const sorts: Sort[] = [...(base.q ? (["relevance"] as const) : []), ...(place ? (["nearest"] as const) : []), "price_asc", "price_desc", "newest"];
  const currentSort = q.data?.pages[0]?.sort ?? refine.sort;
  const nFilters = activeCount(refine);

  const rows: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));

  return (
    <View style={{ flex: 1 }}>
      <LegendList
        data={rows}
        keyExtractor={(r) => r[0]!.id}
        estimatedItemSize={330}
        recycleItems
        onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
        onEndReachedThreshold={0.6}
        contentContainerStyle={{ paddingHorizontal: t.spacing.lg, paddingBottom: 96, flexGrow: 1 }}
        ItemSeparatorComponent={() => <View style={{ height: t.spacing.xl }} />}
        renderItem={({ item: row }) => (
          <View style={{ flexDirection: "row", gap: t.spacing.md }}>
            {row.map((l) => (
              <ProductCard key={l.id} listing={l} />
            ))}
            {row.length === 1 && <View style={{ flex: 1 }} />}
          </View>
        )}
        ListHeaderComponent={
          <View style={{ gap: t.spacing.md, paddingBottom: t.spacing.md }}>
            {header}
            {total !== undefined && (
              <Text variant="caption" color="muted">
                {total} {total === 1 ? "item" : "items"} found{currentSort ? ` · ${sortLabels[currentSort]}` : ""}
              </Text>
            )}
          </View>
        }
        ListFooterComponent={q.isFetchingNextPage ? <Loading /> : null}
        ListEmptyComponent={
          q.isPending ? (
            <Loading />
          ) : q.error ? (
            <ErrorBox error={q.error} onRetry={() => q.refetch()} />
          ) : nFilters ? (
            <EmptyState icon="filter" title="Nothing matches these filters" action="Clear filters" onAction={() => setRefine({ sort: refine.sort })} />
          ) : (
            (empty ?? <EmptyState icon="box" title="Nothing listed here yet" />)
          )
        }
      />

      {/* Sort | Filter bar, pinned to the bottom like a store app */}
      <SafeAreaView edges={["bottom"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: t.colors.background, borderTopWidth: 1, borderTopColor: t.colors.border }}>
        <View style={{ flexDirection: "row", height: 52 }}>
          <BarButton icon="sort" label="Sort" onPress={() => setPanel("sort")} />
          <View style={{ width: 1, marginVertical: t.spacing.md, backgroundColor: t.colors.border }} />
          <BarButton icon="filter" label={nFilters ? `Filter (${nFilters})` : "Filter"} active={nFilters > 0} onPress={() => setPanel("filter")} />
        </View>
      </SafeAreaView>

      <Modal visible={panel !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPanel(null)}>
        {panel && (
          <FilterPanel
            initial={refine}
            start={panel === "sort" ? "sort" : "condition"}
            sorts={sorts}
            onClose={() => setPanel(null)}
            onApply={(r) => {
              setRefine(r);
              setPanel(null);
            }}
          />
        )}
      </Modal>
    </View>
  );
}

function BarButton({ icon, label, active, onPress }: { icon: "sort" | "filter"; label: string; active?: boolean; onPress: () => void }) {
  const t = useAppTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: t.spacing.sm, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={18} color={active ? "accent" : "foreground"} />
      <Text variant="label" color={active ? "accent" : "foreground"} style={{ fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
}

type Facet = "sort" | "condition" | "sellerType" | "brand" | "price" | "trust";

/** Full-screen two-pane filter: facet list on the left, options on the right. */
function FilterPanel({ initial, start, sorts, onApply, onClose }: { initial: Refine; start: Facet; sorts: Sort[]; onApply: (r: Refine) => void; onClose: () => void }) {
  const t = useAppTheme();
  const [draft, setDraft] = useState<Refine>(initial);
  const [facet, setFacet] = useState<Facet>(start);
  const brands = useBrowseBrands();

  const facets: { key: Facet; label: string; set: boolean }[] = [
    { key: "sort", label: "Sort by", set: !!draft.sort },
    { key: "condition", label: "Condition", set: !!draft.condition },
    { key: "sellerType", label: "Seller type", set: !!draft.sellerType },
    { key: "brand", label: "Brand", set: !!draft.brandId },
    { key: "price", label: "Price", set: !!draft.priceMaxPaise },
    { key: "trust", label: "Verified", set: !!draft.verifiedOnly },
  ];

  const options: { label: string; selected: boolean; onPress: () => void }[] =
    facet === "sort"
      ? sorts.map((s) => ({ label: sortLabels[s], selected: draft.sort === s, onPress: () => setDraft({ ...draft, sort: s }) }))
      : facet === "condition"
        ? (Object.keys(conditionLabels) as Condition[])
            .filter((c) => c !== ("for_repair" as Condition))
            .map((c) => ({ label: conditionLabels[c]!, selected: draft.condition === c, onPress: () => setDraft({ ...draft, condition: draft.condition === c ? undefined : c }) }))
        : facet === "sellerType"
          ? (Object.keys(sellerTypeLabels) as SellerType[]).map((s) => ({ label: sellerTypeLabels[s], selected: draft.sellerType === s, onPress: () => setDraft({ ...draft, sellerType: draft.sellerType === s ? undefined : s }) }))
          : facet === "brand"
            ? (brands.data ?? []).map((b) => ({ label: b.name, selected: draft.brandId === b.id, onPress: () => setDraft({ ...draft, brandId: draft.brandId === b.id ? undefined : b.id }) }))
            : facet === "price"
              ? priceCaps.map((p) => ({ label: `Under ₹${(p / 100).toLocaleString("en-IN")}`, selected: draft.priceMaxPaise === p, onPress: () => setDraft({ ...draft, priceMaxPaise: draft.priceMaxPaise === p ? undefined : p }) }))
              : [{ label: "Verified sellers only", selected: !!draft.verifiedOnly, onPress: () => setDraft({ ...draft, verifiedOnly: !draft.verifiedOnly || undefined }) }];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["bottom"]}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: t.spacing.lg, borderBottomWidth: 1, borderBottomColor: t.colors.border }}>
        <Text variant="heading">Sort & filter</Text>
        <Pressable accessibilityLabel="Close" hitSlop={12} onPress={onClose}>
          <Icon name="close" />
        </Pressable>
      </View>
      <View style={{ flex: 1, flexDirection: "row" }}>
        <View style={{ width: 132, backgroundColor: t.colors.default, borderRightWidth: 1, borderRightColor: t.colors.border }}>
          {facets.map((f) => {
            const on = f.key === facet;
            return (
              <Pressable
                key={f.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setFacet(f.key)}
                style={{ paddingVertical: t.spacing.lg, paddingHorizontal: t.spacing.md, backgroundColor: on ? t.colors.background : "transparent", borderLeftWidth: 3, borderLeftColor: on ? t.colors.accent : "transparent", flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}
              >
                <Text variant="label" style={{ flex: 1, fontWeight: on ? "600" : "500" }}>
                  {f.label}
                </Text>
                {f.set && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.colors.accent }} />}
              </Pressable>
            );
          })}
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: t.spacing.sm }}>
          {options.map((o) => (
            <Pressable
              key={o.label}
              accessibilityRole="radio"
              accessibilityState={{ checked: o.selected }}
              onPress={o.onPress}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.spacing.md, paddingVertical: t.spacing.md, paddingHorizontal: t.spacing.lg, opacity: pressed ? 0.6 : 1 })}
            >
              <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: o.selected ? t.colors.accent : t.colors.border, alignItems: "center", justifyContent: "center" }}>
                {o.selected && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.colors.accent }} />}
              </View>
              <Text style={{ flex: 1 }}>{o.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <View style={{ flexDirection: "row", gap: t.spacing.md, padding: t.spacing.lg, borderTopWidth: 1, borderTopColor: t.colors.border }}>
        <Button title="Clear all" variant="secondary" style={{ flex: 1 }} onPress={() => setDraft({})} />
        <Button title="Apply" style={{ flex: 1 }} onPress={() => onApply(draft)} />
      </View>
    </SafeAreaView>
  );
}
