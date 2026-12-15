# State & storage

- **Local storage: `react-native-mmkv` v4** (Nitro, installed with `bun add`; needs a dev build). One instance: `storage` in `app/src/lib/storage.ts` (`createMMKV({ id: "spare-setu" })`), plus typed JSON helpers `kv.getJSON` / `kv.setJSON` / `kv.remove`.
- **Global state: `zustand` v5.** Stores live in `app/src/stores/`, exported from `@/stores`. To persist one, use `persist(..., { storage: createJSONStorage(() => zustandStorage) })`. MMKV is synchronous, so persisted state is there on the first render with no hydration wait.
- **Secrets** (auth session) stay in `expo-secure-store`, never MMKV. MMKV is unencrypted by default.
- **Server data** (listings, orders) is never copied into zustand. It lives in React Query (`@tanstack/react-query`): hooks in `app/src/lib/queries.ts`, fetch wrapper in `app/src/lib/api.ts`.

## Stores
- `useSettingsStore` (`settings` key): `colorScheme` (`system` | `light` | `dark`, used by `AppThemeProvider`), `hasOnboarded`. Select narrowly: `useSettingsStore((s) => s.colorScheme)`. Bump `version` and add `migrate` when the persisted shape changes.
- `useCartStore`, `useBrowseStore`: guest cart, recent searches, recently viewed and last location; persisted to MMKV so the cart survives sign-in and is re-priced at checkout.
- `useCaptureStore` (in-memory): carries camera/audio results back to the form that launched `/camera` or `/audio` via a `target` key.
- `useInventoryDraftStore` (in-memory): editable rows collected from `/scan?for=inventory` or `/ocr?for=inventory` until `/inventory/review` saves them.
- Push token registration stores the current token under MMKV key `push-token` (cleared on sign-out).

## Queries and mutations
- Hooks in `app/src/lib/queries.ts` cover browse, requests, quotes, orders, inventory (`useInventory`, `useInventoryItem`, `useCreateInventory`, `useUpdateInventory`, `useDeleteInventory`, `useConfirmInventory`) and notifications/me (`useMe`, `useUnreadNotifications`, `useNotificationsList`, `useMarkNotificationsRead`). Mutations invalidate the affected query keys (e.g. `["inventory"]`, `keys.dashboard`, `keys.me`).

## Native modules and dev builds

Native code is compiled into the app binary at prebuild/build time. Adding a native package to `package.json` doesn't put it in the running app: nothing fails until a screen *imports* it, and then it crashes ("module could not be found" / "Unimplemented component"). Pure-JS packages (`@legendapp/list`, `@gorhom/bottom-sheet` on top of Reanimated + Gesture Handler) work right away.

Installed and waiting for the next dev build. **Don't import these until it's rebuilt:**
- `expo-dev-client`
- `expo-image-picker` (permissions set in `app.json`)
- `expo-document-picker`
- `expo-clipboard`
- `react-native-keyboard-controller` (wrap the root in `KeyboardProvider` once built)
- also already in `package.json` but not in the current build: `@shopify/react-native-skia`, `expo-blur`

Rebuild: `bunx expo prebuild --clean && bunx expo run:ios` (or `bunx eas-cli build --profile development` / `development-simulator`; profiles are in `app/eas.json`). Always add packages with `bunx expo install` so the versions match the SDK.
