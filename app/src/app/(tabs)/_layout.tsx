import { Tabs } from "expo-router/js-tabs";
import { type IconName } from "@/components/ui";
import { AmberTabBar } from "@/components/tab-bar";
import { useDashboard } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { useCartCount } from "@/stores";
import { isDevanagariLocale, useEffectiveLocale, useTranslation } from "@/lib/i18n";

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
  const viewer = useViewer();
  const cartCount = useCartCount();
  const dash = useDashboard(viewer.ready);
  const seller = !!viewer.business && viewer.business.acceptsRequests !== false;
  const newRequests = dash.data?.seller.newRequests ?? 0;
  const tr = useTranslation();
  const devanagari = isDevanagariLocale(useEffectiveLocale());

  const show = (visible: boolean) => (visible ? undefined : null);

  const tabs: { name: string; title: string; icon: IconName; visible: boolean; badge?: number }[] = [
    { name: "index", title: tr("tabs.home"), icon: "home", visible: true },
    { name: "categories", title: tr("tabs.categories"), icon: "grid", visible: !seller },
    { name: "inbox", title: tr("tabs.inbox"), icon: "bell", visible: seller, badge: newRequests > 0 ? newRequests : undefined },
    { name: "request", title: tr("tabs.request"), icon: "add", visible: true },
    { name: "stock", title: tr("tabs.stock"), icon: "box", visible: seller },
    { name: "cart", title: tr("tabs.cart"), icon: "cart", visible: !seller, badge: cartCount > 0 ? cartCount : undefined },
    { name: "orders", title: tr("tabs.orders"), icon: "orders", visible: true },
  ];

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <AmberTabBar
          tabs={tabs.filter((tab) => tab.visible).map((tab) => ({ ...tab, primary: tab.name === "request" }))}
          activeName={state.routes[state.index].name}
          devanagari={devanagari}
          onPress={(name, focused) => {
            const route = state.routes.find((r) => r.name === name);
            if (!route) return;
            const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          }}
        />
      )}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            href: show(tab.visible),
          }}
        />
      ))}
    </Tabs>
  );
}
