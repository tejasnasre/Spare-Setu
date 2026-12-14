import { Tabs } from "expo-router/js-tabs";
import { useAppTheme } from "@/theme";
import { Icon, type IconName } from "@/components/ui";
import { fontFamilies } from "@/theme/fonts";
import { useCartCount } from "@/stores";

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: "index", title: "Home", icon: "home" },
  { name: "categories", title: "Categories", icon: "grid" },
  { name: "request", title: "Request", icon: "add" },
  { name: "cart", title: "Cart", icon: "cart" },
  { name: "orders", title: "Orders", icon: "orders" },
];

export default function TabsLayout() {
  const t = useAppTheme();
  const cartCount = useCartCount();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.accent,
        tabBarInactiveTintColor: t.colors.muted,
        tabBarStyle: { backgroundColor: t.colors.background, borderTopColor: t.colors.border },
        tabBarLabelStyle: { fontFamily: fontFamilies["500"], fontSize: 11 },
        tabBarBadgeStyle: { backgroundColor: t.colors.accent, color: t.colors.accentForeground, fontFamily: fontFamilies["600"], fontSize: 11 },
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarBadge: tab.name === "cart" && cartCount > 0 ? cartCount : undefined,
            tabBarIcon: ({ color }) => <Icon name={tab.icon} tint={color as string} size={tab.name === "request" ? 30 : 24} />,
          }}
        />
      ))}
    </Tabs>
  );
}
