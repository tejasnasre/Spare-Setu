import { useEffect, useState } from "react";
import { ActivityIndicator, LogBox, StyleSheet, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppThemeProvider, useAppTheme } from "@/theme";
import { useEffectiveLocale } from "@/lib/i18n";
import { configureNotificationHandler } from "@/lib/notifications";
import { useNotifications } from "@/lib/notifications/use-notifications";
import { usePushRegistration } from "@/lib/notifications/use-push-registration";
import { setActiveOrg } from "@/lib/api";
import { useViewer } from "@/lib/session";

configureNotificationHandler();

// Emitted from inside @gorhom/bottom-sheet (useAnimatedStyle deps); ignored on native, harmless. Not from our code.
LogBox.ignoreLogs(["[Reanimated] Dependencies should only be used on the web"]);

/**
 * Browse-first: anyone can use the tabs, search and product pages. Signing in is a modal
 * opened only when needed (checkout, requests, orders). A signed-in user without a business
 * is sent to onboarding before anything else.
 */
function Gate() {
  const t = useAppTheme();
  const viewer = useViewer();
  const insets = useSafeAreaInsets();
  useNotifications();
  usePushRegistration(viewer.signedIn);
  // Coloured status bar: SDK 58 expo-status-bar has no background-color prop
  // and Android edge-to-edge ignores the native bar colour, so paint the top
  // safe-area strip in accent amber and keep dark icons readable on it in
  // both colour schemes.
  const statusBar = <StatusBar style="dark" animated />;
  const statusBarStrip = insets.top > 0 ? (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: t.colors.accent, zIndex: 9999 }} />
  ) : null;

  // Only the very first session load may show the spinner. better-auth refetches the session
  // whenever the app returns to the foreground (permission prompts, camera, switching apps); if
  // that swapped the Stack for a spinner, the whole navigation tree remounted and dropped the
  // user back on Home mid-flow. After boot, refetches update in place.
  const [booted, setBooted] = useState(false);
  if (!viewer.pending && !booted) setBooted(true);

  if (viewer.pending && !booted) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.background }}>
        {statusBar}
        <ActivityIndicator color={t.colors.accent} />
        {statusBarStrip}
      </View>
    );
  }

  setActiveOrg(viewer.business?.id ?? null);
  const needsBusiness = viewer.signedIn && !viewer.business;

  return (
    <>
      {statusBar}
      {/* No native headers anywhere: every screen renders its own header (ScreenHeader)
          and owns its top safe-area. The stack only handles transitions + status bar. */}
      <Stack
        screenOptions={{
          headerShown: false,
          statusBarStyle: "dark",
        }}
      >
        <Stack.Protected guard={needsBusiness}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={!needsBusiness}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="search" options={{ animation: "fade" }} />
          <Stack.Screen name="category/[id]" />
          <Stack.Screen name="product/[id]" />
          <Stack.Screen name="account" />
          <Stack.Screen name="scan" options={{ animation: "fade" }} />
          <Stack.Screen name="ocr" />
          <Stack.Screen name="photo-search" />
        </Stack.Protected>
        <Stack.Protected guard={!viewer.signedIn}>
          <Stack.Screen name="sign-in" options={{ presentation: "modal" }} />
        </Stack.Protected>
        <Stack.Protected guard={viewer.ready}>
          <Stack.Screen name="incoming" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="inventory/index" />
          <Stack.Screen name="inventory/new" />
          <Stack.Screen name="inventory/[id]" />
          <Stack.Screen name="inventory/review" />
          <Stack.Screen name="requests/[id]" />
          <Stack.Screen name="requests/edit" />
          <Stack.Screen name="quote/[id]" />
          <Stack.Screen name="orders/[id]" />
          <Stack.Screen name="camera" />
          <Stack.Screen name="audio" />
        </Stack.Protected>
      </Stack>
      {statusBarStrip}
    </>
  );
}

/**
 * Remount the whole navigation tree when the effective language changes.
 * Translated strings come from a stable `translate` fn + global i18n.locale,
 * so a store-driven re-render doesn't reliably re-translate every already
 * mounted screen (focused screens can keep stale strings). Keying `Gate` on
 * the locale forces every screen to re-render in the new language at once.
 *
 * That remount takes a beat, so we show a brief spinner over the old UI first
 * (painted before we swap the key) and clear it once the new tree has mounted.
 */
function LocaleGate() {
  const t = useAppTheme();
  const targetLocale = useEffectiveLocale();
  const [renderLocale, setRenderLocale] = useState(targetLocale);

  // When the language changes, hold the rendered tree for one frame so the
  // spinner paints over the old UI, then swap the key to remount. The spinner
  // frame stays on screen while the remount blocks the JS thread, so the user
  // sees a loading state instead of a frozen/half-swapped UI.
  useEffect(() => {
    if (targetLocale === renderLocale) return;
    const raf = requestAnimationFrame(() => setRenderLocale(targetLocale));
    return () => cancelAnimationFrame(raf);
  }, [targetLocale, renderLocale]);

  const switching = targetLocale !== renderLocale;

  return (
    <>
      <Gate key={renderLocale} />
      {switching ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.background, alignItems: "center", justifyContent: "center", zIndex: 10000 }]}>
          <ActivityIndicator size="large" color={t.colors.accent} />
        </View>
      ) : null}
    </>
  );
}

export default function RootLayout() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
      }),
  );
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Native keyboard tracking for KeyboardAwareScrollView (Screen `keyboard` prop). */}
      <KeyboardProvider>
        <QueryClientProvider client={client}>
          <AppThemeProvider>
            <LocaleGate />
          </AppThemeProvider>
        </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
