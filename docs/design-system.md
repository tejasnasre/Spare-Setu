# Design system — "Amber Minimal"

Source tokens are OKLCH (web CSS). React Native can't parse `oklch()`, so they were converted to sRGB hex in `app/src/theme/colors.ts` (original OKLCH kept as comments). If the palette changes, re-convert rather than eyeballing.

- `app/src/theme/colors.ts` — light/dark color tokens (camelCase of the CSS vars: `--surface-foreground` → `surfaceForeground`).
- `app/src/theme/tokens.ts` — spacing (4pt), radius, typography, shadows (CSS strings via RN `boxShadow`; none in dark mode, where cards get a 1px border instead).
- `app/src/theme/index.tsx` — `AppThemeProvider` (follows system light/dark, also themes Expo Router navigators) and `useAppTheme()`.
- `app/src/components/ui/` — primitives: `Text`, `Button`, `Input`, `Card`, `Badge`, `Divider`, `Screen`. Import from `@/components/ui`.

Rules: use tokens through `useAppTheme()`. Don't hardcode colors. Use `surface` for in-page containers and `overlay` for floating ones. `accent` is the primary action color.

## Font — Geist

- Files: `app/assets/font/Geist/*.ttf` (9 static weights), embedded at build time by the `expo-font` config plugin in `app.json`. Needs a prebuild / new dev build to take effect (not Expo Go).
- One family per weight (`Geist-Regular`, `Geist-SemiBold`, …). See `app/src/theme/fonts.ts`. Don't use `fontWeight` with custom fonts on Android. The `Text` component maps any `fontWeight` in `style` to the matching Geist family.
- Embedding doesn't apply on web. If web is needed, load the same files with `useFonts` there.

## Reacticx primitives (themed)

Copied from Reacticx into `app/src/shared/components/`: `alert`, `avatar`, `dialog`, `list`, `switch`, `tabs`. Exported from `@/components/ui`, alongside two wrappers: `ConfirmDialog` (title, description, up to two of our `Button`s) and `Notice` (inline status message built on `Alert`).

- **Colors:** every palette comes from `app/src/theme/reacticx.ts`, which maps our tokens onto each component (switch on = `accent`, tabs = `segment` pill on `fieldBackground`, alerts = tinted `danger`/`success`/`accent`). The `theme` prop is optional and defaults to the app scheme. Don't edit the hex values in the components' `const.ts`; they are no longer used.
- **Fonts:** all text styles use Geist families (`fontFamilies[...]`).
- **Performance changes vs upstream:**
  - The dialog has no `expo-blur` (only the themed scrim).
  - The list uses a plain `View` with `borderCurve: "continuous"` instead of the Skia `SquircleView`.
  - The avatar fallback is a flat accent tint instead of a gradient mesh.
  - Shared values are written with `.set()` (React Compiler safe).
- Where they are used:
  - **Dialog:** accept an offer, the handover code after a quick-buy, sign out.
  - **Alert:** the unverified notice, form errors, "Order placed".
  - **Switch:** "Equivalent part OK" (`acceptEquivalents`).
  - **Tabs:** My Orders, appearance.
  - **List:** Account.
  - **Avatar:** Home and Account.
- `react-native-reanimated`, `react-native-gesture-handler` and `react-native-svg` must stay at the SDK-pinned versions (`bunx expo install …`). Reanimated 4.8 needs Worklets 0.14 and crashes the current build.

## Bottom sheet and lists

- **`Sheet`** (`@/components/ui`) is a themed `@gorhom/bottom-sheet` controlled by `open` / `onClose`. Render it as the last child of a screen. It sizes to its content and closes with a swipe down or a backdrop tap. It is mounted only while open, because imperative `present()` / `snapToIndex()` on an already-mounted sheet was silently ignored on our RN 0.88 + Reanimated 4.7 build (that's also why there is no `BottomSheetModalProvider`). Used for quick-buy in Search.
- **Lists:** use `LegendList` from `@legendapp/list/react-native` for any data list (Search results, My Orders). It virtualizes and recycles rows, which keeps low-end Android smooth. Notes:
  - Pass `estimatedItemSize`.
  - Use `ItemSeparatorComponent` for spacing, because `gap` in `contentContainerStyle` doesn't apply to its positioned rows.
  - Add `recycleItems` only when rows hold no local state.
  - Use `key={…}` to reset the list when switching between different row types.
- **Icons:** only `Icon` (`src/components/ui/icon.tsx`), which maps app names to [Lucide](https://lucide.dev/icons) glyphs via `@react-native-vector-icons/lucide/static` (font bundled natively by its config plugin in `app.json`; same look on iOS and Android). Add new names to the map instead of importing `Lucide` in screens; vendored Reacticx components may import `Lucide` directly. Don't add `@expo/vector-icons` or `react-native-vector-icons` back: mixing icon-font packages renders icons as "?" boxes ([Expo: moving away from @expo/vector-icons](https://expo.dev/blog/moving-away-from-expo-vector-icons)).
