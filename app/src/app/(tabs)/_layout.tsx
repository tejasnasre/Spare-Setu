import { Tabs } from "expo-router/js-tabs";
import { useAppTheme } from "@/theme";
import { Icon, type IconName } from "@/components/ui";
import { fontFamilies } from "@/theme/fonts";
import { useDashboard } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { useCartCount } from "@/stores";

/**
 * Role-wise bottom tabs.
 *
 * Guests and buyer-only businesses (onboarding intent "Buy parts", stored as
 * `acceptsRequests: false`) keep the storefront tabs. Businesses that accept
 * quote requests (intent "Sell parts" / "Buy and sell") instead get Inbox and
 * Stock tabs; Categories and Cart stay reachable from Home shortcuts, search
 * and product pages. Hidden tabs (`href: null`) keep their routes working for
 * programmatic navigation (Home hero, "Go to cart", deep links).
 */
export default function TabsLayout() {
  const t = useAppTheme();
  const viewer = useViewer();
  const cartCount = useCartCount();
  const dash = useDashboard(viewer.ready);
  const seller = !!viewer.business && viewer.business.acceptsRequests !== false;
  const newRequests = dash.data?.seller.newRequests ?? 0;

  const show = (visible: boolean) => (visible ? undefined : null);

  const tabs: { name: string; title: string; icon: IconName; visible: boolean; badge?: number }[] = [
    { name: "index", title: "Home", icon: "home", visible: true },
    { name: "categories", title: "Categories", icon: "grid", visible: !seller },
    { name: "inbox", title: "Inbox", icon: "bell", visible: seller, badge: newRequests > 0 ? newRequests : undefined },
    { name: "request", title: "Request", icon: "add", visible: true },
    { name: "stock", title: "Stock", icon: "box", visible: seller },
    { name: "cart", title: "Cart", icon: "cart", visible: !seller, badge: cartCount > 0 ? cartCount : undefined },
    { name: "orders", title: "Orders", icon: "orders", visible: true },
  ];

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
            href: show(tab.visible),
            tabBarBadge: tab.badge,
            tabBarIcon: ({ color }) => <Icon name={tab.icon} tint={color as string} size={tab.name === "request" ? 30 : 24} />,
          }}
        />
      ))}
    </Tabs>
  );
}
