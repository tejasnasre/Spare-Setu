import { useState } from "react";
import { View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Chip } from "@/components/ui";
import { EmptyState } from "@/components/shop";
import { RailScroll } from "@/components/shop/catalog";
import { ListingBrowser } from "@/components/shop/listing-browser";
import { useBrowseCategories } from "@/lib/queries";
import type { BrowseCategory } from "@/lib/types";

function find(list: BrowseCategory[], id: string): BrowseCategory | undefined {
  for (const c of list) {
    if (c.id === id) return c;
    const hit = find(c.children, id);
    if (hit) return hit;
  }
}

/** Category listing: subcategory chips on top, then the shared grid with sort/filter. */
export default function CategoryScreen() {
  const t = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cats = useBrowseCategories();
  const cat = cats.data ? find(cats.data, id) : undefined;
  const [sub, setSub] = useState<string | null>(null);
  const children = (cat?.children ?? []).filter((c) => c.itemCount > 0);

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <Stack.Screen options={{ title: cat?.name ?? "" }} />
      <ListingBrowser
        key={sub ?? id}
        base={{ categoryId: sub ?? id }}
        header={
          children.length > 0 ? (
            <View style={{ marginHorizontal: -t.spacing.lg, paddingTop: t.spacing.sm }}>
              <RailScroll gap={t.spacing.sm}>
                <Chip label="All" selected={!sub} onPress={() => setSub(null)} />
                {children.map((c) => (
                  <Chip key={c.id} label={`${c.name} · ${c.itemCount}`} selected={sub === c.id} onPress={() => setSub(c.id)} />
                ))}
              </RailScroll>
            </View>
          ) : undefined
        }
        empty={
          <EmptyState
            icon="box"
            title="Nothing listed here yet"
            body="Post a request and sellers who deal in this category get alerted."
            action="Post a request"
            onAction={() => router.push({ pathname: "/request", params: { title: cat?.name ?? "" } })}
          />
        }
      />
    </View>
  );
}
