import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { CategoryTile } from "@/components/shop/catalog";
import { useBrowseCategories } from "@/lib/queries";
import { useTranslation } from "@/lib/i18n";

/** All top-level categories as a 4-column icon grid; stocked ones first. */
export default function Categories() {
  const t = useAppTheme();
  const tr = useTranslation();
  const cats = useBrowseCategories();
  const list = [...(cats.data ?? [])].sort((a, b) => Number(b.itemCount > 0) - Number(a.itemCount > 0));
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <ScrollView contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.lg }}>
        <Text variant="title">{tr("tabs.categories")}</Text>
        {cats.isPending ? (
          <Loading />
        ) : cats.error ? (
          <ErrorBox error={cats.error} onRetry={() => cats.refetch()} />
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: t.spacing.lg }}>
            {list.map((c) => (
              <View key={c.id} style={{ width: "24%", alignItems: "center", opacity: c.itemCount ? 1 : 0.55 }}>
                <CategoryTile name={c.name} slug={c.slug} count={c.itemCount} size={64} onPress={() => router.push(`/category/${c.id}`)} />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
