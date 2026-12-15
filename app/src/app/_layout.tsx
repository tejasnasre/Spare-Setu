import { useState } from "react";
import { ActivityIndicator, LogBox, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AppThemeProvider, useAppTheme } from "@/theme";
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
  useNotifications();
  usePushRegistration(viewer.signedIn);
  const statusBar = <StatusBar style={t.scheme === "dark" ? "light" : "dark"} />;

  if (viewer.pending) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.background }}>
        {statusBar}
        <ActivityIndicator color={t.colors.accent} />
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
          statusBarStyle: t.scheme === "dark" ? "light" : "dark",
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
        </Stack.Protected>
        <Stack.Protected guard={!viewer.signedIn}>
          <Stack.Screen name="sign-in" options={{ presentation: "modal" }} />
        </Stack.Protected>
        <Stack.Protected guard={viewer.ready}>
          <Stack.Screen name="incoming" />
          <Stack.Screen name="notifications" />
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
      <QueryClientProvider client={client}>
        <AppThemeProvider>
          <Gate />
        </AppThemeProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
