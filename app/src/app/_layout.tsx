import { useState } from "react";
import { ActivityIndicator, LogBox, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AppThemeProvider, useAppTheme } from "@/theme";
import { configureNotificationHandler } from "@/lib/notifications";
import { useNotifications } from "@/lib/notifications/use-notifications";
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
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: "minimal",
          headerShadowVisible: false,
          // Native-stack screens own the status bar; follow the in-app theme, not the OS setting.
          statusBarStyle: t.scheme === "dark" ? "light" : "dark",
        }}
      >
        <Stack.Protected guard={needsBusiness}>
          <Stack.Screen name="onboarding" options={{ title: "Your business", headerTransparent: false, headerStyle: { backgroundColor: t.colors.background } }} />
        </Stack.Protected>
        <Stack.Protected guard={!needsBusiness}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="search" options={{ headerShown: false, animation: "fade" }} />
          <Stack.Screen name="category/[id]" options={{ title: "" }} />
          <Stack.Screen name="product/[id]" options={{ title: "" }} />
          <Stack.Screen name="account" options={{ title: "Account", headerTransparent: false, headerStyle: { backgroundColor: t.colors.background } }} />
        </Stack.Protected>
        <Stack.Protected guard={!viewer.signedIn}>
          <Stack.Screen name="sign-in" options={{ presentation: "modal", headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={viewer.ready}>
          <Stack.Screen name="requests/[id]" options={{ title: "Request" }} />
          <Stack.Screen name="orders/[id]" options={{ title: "Order" }} />
          <Stack.Screen name="camera" options={{ headerShown: false }} />
          <Stack.Screen name="audio" options={{ title: "Voice note", headerTransparent: false, headerStyle: { backgroundColor: t.colors.background } }} />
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
