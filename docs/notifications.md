# Notifications

Uses `expo-notifications` (config plugin in `app/app.json`, accent color `#f59e0a`). Needs a development build. Expo Go doesn't support push on Android.

- `app/src/lib/notifications/index.ts`: foreground handler, Android `default` channel, `requestNotificationPermission()`, `scheduleLocalNotification({ title, body, data, seconds })`, cancel helpers, `getExpoPushToken()`.
- `app/src/lib/notifications/use-notifications.ts`: mounted in the root layout. It asks for permission on app open. It maps backend notification `data` keys to routes (`notificationRoute`) and opens them on tap: `data.url` first, then `orderId` → `/orders/:id`, `requestId` → `/requests/:id`, `verification.result`/`status` → `/account`, `threadId` → `/orders`. Foreground pushes and taps invalidate notification, `/v1/me`, and related query keys so badges and lists refresh.
- `app/src/lib/notifications/use-push-registration.ts`: `usePushRegistration(signedIn)` in the root `Gate`. When signed in on a device with an Expo token, it registers the token with `POST /v1/me/push-tokens` and stores it in MMKV (`push-token`). On sign-out the account screen deletes the stored token server-side (best-effort) and clears it locally.
- Notification list: `app/src/app/notifications.tsx` (`/notifications`) paginates `GET /v1/me/notifications`, marks one or all read (`POST /v1/me/notifications/read`), opens the routed screen per row, and pulls to refresh. Home shows a bell with an unread badge fed by `unreadNotifications` on `GET /v1/me` (`useMe`/`useUnreadNotifications`).

## Push setup
1. `bunx eas-cli init` adds the EAS `projectId` (`getExpoPushToken()` returns null without it). Set up FCM credentials for Android and APNs for iOS with EAS.
2. After login the app sends the Expo token to `POST /v1/me/push-tokens`; the backend stores it per user/device and prunes dead tokens.
3. Backend sends through the Expo Push API (`https://exp.host/--/api/v2/push/send`).
