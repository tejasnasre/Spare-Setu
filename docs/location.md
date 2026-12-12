# Location

Uses `expo-location` (config plugin in `app/app.json` with the iOS "when in use" permission text). Foreground only. Background location is not enabled.

- `app/src/lib/location.ts`: `requestLocationPermission()`, `getCurrentLocation()` (uses the last known fix if under 5 min old, otherwise a fresh position at Balanced accuracy), and a `useLocation({ askOnMount })` hook returning `{ status, location, error, request }`.
- The home screen (`app/src/app/index.tsx`) asks for permission on open.
- If the user denies it permanently, `request()` won't prompt again. Send them to system settings (`Linking.openSettings()`).
