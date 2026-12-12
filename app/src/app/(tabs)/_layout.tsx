import { Tabs } from "expo-router/js-tabs";
import { useAppTheme } from "@/theme";
import { Icon, type IconName } from "@/components/ui";
import { fontFamilies } from "@/theme/fonts";

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: "index", title: "Home", icon: "home" },
  { name: "search", title: "Search", icon: "search" },
  { name: "request", title: "Request", icon: "add" },
  { name: "orders", title: "My Orders", icon: "orders" },
  { name: "account", title: "Account", icon: "account" },
];

export default function TabsLayout() {
  const t = useAppTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.accent,
        tabBarInactiveTintColor: t.colors.muted,
        tabBarStyle: { backgroundColor: t.colors.background, borderTopColor: t.colors.border },
        tabBarLabelStyle: { fontFamily: fontFamilies["500"], fontSize: 11 },
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color }) => <Icon name={tab.icon} tint={color as string} size={tab.name === "request" ? 30 : 24} />,
          }}
        />
      ))}
    </Tabs>
  );
}
