# Notifications

Remote push via the [Expo Push Service](https://docs.expo.dev/push-notifications/sending-notifications/) and local notifications through `expo-notifications` (config plugin in `app/app.json`, accent color `#f59e0a`, Android default channel `default`). Push requires a development build; Expo Go doesn't support Android push.

## App

- `app/src/lib/notifications/index.ts`: foreground handler, Android channels (`default` + `urgent`), `requestNotificationPermission()`, `scheduleLocalNotification({ title, body, data, seconds })`, cancel helpers, `getExpoPushToken()`. Permission checks accept iOS `AUTHORIZED`, `PROVISIONAL` and `EPHEMERAL` states.
- `app/src/lib/notifications/use-notifications.ts`: mounted in the root layout. It asks for permission on app open. A notification response listener is registered at module load (so cold-start taps on iOS are caught), and the hook also checks `getLastNotificationResponse()` on mount and clears it after opening, so remounts (e.g. language switch) don't re-open the same screen. It maps backend notification `data` keys to routes (`notificationRoute`): `data.url` first, then `orderId` → `/orders/:id`, `requestId` → `/requests/:id`, `verification.result`/`status` → `/account`, `threadId` → `/orders`. Foreground pushes and taps invalidate notification, `/v1/me`, and related query keys so badges and lists refresh.
- `app/src/lib/notifications/use-push-registration.ts`: `usePushRegistration(signedIn)` in the root `Gate`. When signed in, it requests permission, gets the Expo token and registers it with `POST /v1/me/push-tokens`, storing it in MMKV (`push-token`). When the native push token rolls (`addPushTokenListener`), it re-fetches the Expo token and re-registers, unregistering the old one. On foreground without a stored token it retries (e.g. permission just enabled in Settings). On sign-out the account screen deletes the stored token server-side (best-effort) and clears it locally.
- Notification list: `app/src/app/notifications.tsx` (`/notifications`) paginates `GET /v1/me/notifications`, marks one or all read (`POST /v1/me/notifications/read`), opens the routed screen per row, and pulls to refresh. Home shows a bell with an unread badge fed by `unreadNotifications` on `GET /v1/me` (`useMe`/`useUnreadNotifications`).

## Backend

- `backend/src/lib/notify.ts`: `notifyOrg` / `notifyUsers` insert an in-app `notification` row, then asynchronously call `sendPush` (and queue email when requested). Line-down alerts (`request.line_down`) use Android channel `urgent` and high priority; everything else uses `default`.
- Sending: batches of up to 100 messages to `https://exp.host/--/api/v2/push/send`. Network errors, HTTP 429 (honouring `Retry-After`) and 5xx are retried with exponential backoff (4 attempts). Requests include an `Authorization: Bearer $EXPO_ACCESS_TOKEN` header when `EXPO_ACCESS_TOKEN` is set (needed only if Enhanced Push Security is enabled in the Expo dashboard).
- Tickets & receipts: successful tickets are stored in `push_receipt` (`backend/src/db/schema/domain.ts`, migration `0004_*`). The jobs sweeper (`backend/src/jobs/sweeper.ts`) calls `checkPushReceipts()` every minute under the advisory lock: tickets older than 15 minutes are checked via `/push/getReceipts` in batches of 1000, `DeviceNotRegistered` tokens are deleted, other errors are logged, and receipts older than 24h are cleaned up. The same `DeviceNotRegistered` pruning happens immediately from push ticket errors.

## Push setup

1. Set the EAS `projectId` with `bunx eas-cli init` (writes `expo.extra.eas.projectId` to `app.json`), or set `EXPO_PUBLIC_EAS_PROJECT_ID` in `app/.env`. `getExpoPushToken()` returns null without it.
2. Configure push credentials with EAS: FCM V1 service account for Android (`google-services.json`), APNs key for iOS (`eas credentials` / first dev build prompt).
3. Build and install a development build (`eas build --profile development` or `bunx expo run:android` / `run:ios`). Start the app, sign in, and accept the notification permission prompt. The token is then posted to `POST /v1/me/push-tokens`.
4. Optional: set `EXPO_ACCESS_TOKEN` in the backend env if Enhanced Push Security is enabled in the Expo dashboard.
5. Run pending database migrations (`bun run db:migrate` / `bun run prod:migrate`) so `push_receipt` exists.
6. Test with the [Expo push notifications tool](https://expo.dev/notifications) using the logged `ExponentPushToken[...]`, or trigger an in-app event (new request, quote, order status) from another account.
