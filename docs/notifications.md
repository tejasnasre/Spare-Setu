# Notifications

Uses `expo-notifications` (config plugin in `app/app.json`, accent color `#f59e0a`). Needs a development build. Expo Go doesn't support push on Android.

- `app/src/lib/notifications/index.ts`: foreground handler, Android `default` channel, `requestNotificationPermission()`, `scheduleLocalNotification({ title, body, data, seconds })`, cancel helpers, `getExpoPushToken()`.
- `app/src/lib/notifications/use-notifications.ts`: mounted in the root layout. It asks for permission on app open. When a notification is tapped, it opens the app route in `data.url`.

## Push (later)
1. `bunx eas-cli init` to add the EAS `projectId`. Set up FCM credentials for Android and APNs for iOS with EAS.
2. After login, send `getExpoPushToken()` to the backend (add an endpoint plus a push token table).
3. Backend sends through the Expo Push API (`https://exp.host/--/api/v2/push/send`).
