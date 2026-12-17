import { createAuthClient } from "better-auth/react";
import { expoClient } from "@better-auth/expo/client";
import { adminClient, emailOTPClient, organizationClient, phoneNumberClient } from "better-auth/client/plugins";
import * as SecureStore from "expo-secure-store";

// Backend base URL. On a physical device use your machine's LAN IP, not localhost.
const baseURL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000";

export const authClient = createAuthClient({
  baseURL,
  plugins: [
    expoClient({
      scheme: "sparesetu", // must match "scheme" in app.json and the backend's trusted origin
      storagePrefix: "sparesetu",
      cookiePrefix: "sparesetu", // must match advanced.cookiePrefix in backend/src/lib/auth.ts
      storage: SecureStore,
    }),
    // Businesses are Better Auth organizations: create/switch/invite via authClient.organization.*
    organizationClient(),
    // Email OTP sign-in / sign-up: authClient.emailOtp.sendVerificationOtp + authClient.signIn.emailOtp
    emailOTPClient(),
    // Mobile OTP sign-in / sign-up: authClient.phoneNumber.sendOtp + authClient.phoneNumber.verify
    phoneNumberClient(),
    adminClient(),
  ],
});

export const { signIn, signUp, signOut, useSession } = authClient;
