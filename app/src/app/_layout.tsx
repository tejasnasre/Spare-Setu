import { useState } from "react";
import { ActivityIndicator, LogBox, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AppThemeProvider, useAppTheme } from "@/theme";
import { configureNotificationHandler } from "@/lib/notifications";
import { useNotifications } from "@/lib/notifications/use-notifications";
import { useSession } from "@/lib/auth-client";
import { setActiveOrg } from "@/lib/api";
import { useMyBusinesses } from "@/lib/queries";

configureNotificationHandler();

// Emitted from inside @gorhom/bottom-sheet (useAnimatedStyle deps); ignored on native, harmless. Not from our code.
LogBox.ignoreLogs(["[Reanimated] Dependencies should only be used on the web"]);

/**
 * Three gates, so the user is always one obvious step from buying:
 * signed out → (auth) · signed in, no business yet → onboarding · otherwise → (tabs).
 */
function Gate() {
  const t = useAppTheme();
  const session = useSession();
  const signedIn = !!session.data;
  const businesses = useMyBusinesses(signedIn);
  useNotifications();
  const statusBar = (
    <StatusBar style={t.scheme === "dark" ? "light" : "dark"} />
  );

  if (session.isPending || (signedIn && businesses.isPending)) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: t.colors.background,
        }}
      >
        {statusBar}
        <ActivityIndicator color={t.colors.accent} />
      </View>
    );
  }

  const list = businesses.data ?? [];
  const active =
    list.find((b) => b.id === session.data?.session.activeOrganizationId) ??
    list.find((b) => b.profileComplete);
  setActiveOrg(active?.id ?? null);
  const ready = signedIn && !!active;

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
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !active}>
          <Stack.Screen
            name="onboarding"
            options={{ title: "Your business" }}
          />
        </Stack.Protected>
        <Stack.Protected guard={ready}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="requests/[id]" options={{ title: "Request" }} />
          <Stack.Screen name="orders/[id]" options={{ title: "Order" }} />
          <Stack.Screen name="camera" options={{ headerShown: false }} />
          <Stack.Screen name="audio" options={{ title: "Voice note" }} />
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
