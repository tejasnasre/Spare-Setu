# Location

Uses `expo-location` (config plugin in `app/app.json` with the iOS "when in use" permission text). Foreground only. Background location is not enabled.

- `app/src/lib/location.ts`:
  - `requestLocationPermission()`, `getCurrentLocation()` (uses the last known fix if under 5 min old, otherwise a fresh position at Balanced accuracy).
  - `getAreaLabel(lat, lng)` / `areaLabel(address)` — reverse geocoding via `Location.reverseGeocodeAsync`, turned into a short "area, city" name (e.g. `Hingna, Nagpur`). Never throws; returns `null` when geocoding is unavailable, so callers fall back to "Current location". Successful lookups are cached per ~100 m cell, and concurrent lookups for the same cell share one request.
  - `useLocation({ askOnMount })` hook returning `{ status, location, area, error, request }`. `area` fills in asynchronously after the position resolves, so a slow geocode never delays the coordinates.
- The home screen (`app/src/app/(tabs)/index.tsx`) shows "Showing distance from Hingna, Nagpur" in the location row. A place saved before area names existed is upgraded silently on mount.
- Onboarding (`app/src/app/onboarding.tsx`) shows the detected area in its location card.
- If the user denies it permanently, `request()` won't prompt again. Send them to system settings (`Linking.openSettings()`).
