# Design system — "Amber Minimal"

Source tokens are OKLCH (web CSS). React Native can't parse `oklch()`, so they were converted to sRGB hex in `app/src/theme/colors.ts` (original OKLCH kept as comments). If the palette changes, re-convert rather than eyeballing.

- `app/src/theme/colors.ts` — light/dark color tokens (camelCase of the CSS vars: `--surface-foreground` → `surfaceForeground`).
- `app/src/theme/tokens.ts` — spacing (4pt), radius, typography. There are no shadow token groups: the app is flat in both light and dark mode. Cards, lists, inputs, dialogs, switches and the tabs indicator use a 1px border (or a filled track) instead of `boxShadow` / `elevation`; don't add drop shadows back.
- `app/src/theme/index.tsx` — `AppThemeProvider` (follows system light/dark, also themes Expo Router navigators) and `useAppTheme()`.
- `app/src/components/ui/` — primitives: `Text`, `Button`, `Input`, `Card`, `Badge`, `Divider`, `Screen`. Import from `@/components/ui`.

Rules: use tokens through `useAppTheme()`. Don't hardcode colors. Use `surface` for in-page containers and `overlay` for floating ones. `accent` is the primary action color.

## Font — Geist

- Files: `app/assets/font/Geist/*.ttf` (9 static weights), embedded at build time by the `expo-font` config plugin in `app.json`. Needs a prebuild / new dev build to take effect (not Expo Go).
- One family per weight (`Geist-Regular`, `Geist-SemiBold`, …). See `app/src/theme/fonts.ts`. Don't use `fontWeight` with custom fonts on Android. The `Text` component maps any `fontWeight` in `style` to the matching Geist family.
- Embedding doesn't apply on web. If web is needed, load the same files with `useFonts` there.

## Reacticx primitives (themed)

Copied from Reacticx into `app/src/shared/components/`: `alert`, `avatar`, `dialog`, `list`, `otp-input`, `switch`, `tabs`. Exported from `@/components/ui` (except `otp-input`, imported from `@/shared/components/otp-input`), alongside two wrappers: `ConfirmDialog` (title, description, up to two of our `Button`s) and `Notice` (inline status message built on `Alert`). All of them are flat: no `shadow*`, `boxShadow` or `elevation`. `Alert`'s root had its Android `elevation` removed because it drew a stray outer ring and square inner box; `List`'s card is a 1px-bordered surface (the old elevation 4 was what made Account look shadowed), and `Dialog` / switch thumb / tabs indicator are border- or fill-only too.

## Gradient hero card

`GrainFill` (`@/components/ui`, `src/components/ui/grain-fill.tsx`) is a Skia paper-grain linear gradient that fills its absolutely-positioned parent (`overflow: "hidden"` + `borderRadius` to clip). Pass `colors` as a `[light, deep]` pair and optional `grain` (0–1). Use it for one hero/promo surface per screen only — never inside lists or repeated rows. Current uses: sign-in modal hero (`app/src/app/sign-in.tsx`) and the Account promo card.

## Forms & keyboard

`Screen` (`@/components/ui/screen.tsx`) owns safe areas and scrolling. Pass `keyboard` with `scroll` to render a `KeyboardAwareScrollView` from `react-native-keyboard-controller` (wrapped in `KeyboardProvider` at the root of `app/src/app/_layout.tsx`); it keeps the focused input and submit button above the Android keyboard, which plain `KeyboardAvoidingView` with `behavior={undefined}` on Android does not. Use `<Screen scroll keyboard>` for every form screen (sign-in OTP, onboarding, profile). The profile editor also uses it for its long business form.

Also vendored, used through thin wrappers in specific spots only:

- `verified-shine` → `VerifiedBadge` (`@/components/ui`): seller row on product detail. Static `<Icon name="verified" />` everywhere else, especially lists, because a looping shine per row costs frames on low-end Android. Pauses under Reduce Motion.
- `qr-code` → `PartQr` (`@/components/ui`): inventory item detail (inline pill; encodes the raw part number, so the in-app scanner `/scan` resolves it straight to a part search) and product detail (`compact` mode: a small 30pt icon button on the tags row that opens the expanded QR in a centered modal; encodes the `sparesetu://product/<id>` deep link, so a scan opens that product; pass `value`, `label` and `shareMessage`). Stays light in dark mode so it scans. The root press scale was toned down from 1.5× to 0.97×.
- `animated-input-bar` → `SearchHint` (`@/components/shop/search-hint`): display-only placeholder in Home's tap-to-search bar that cycles example queries (examples only; the longer "Part number, name or brand" hint is the static fallback and a11y label, since it wraps on narrow phones). Home's search row is the field plus three 42pt quick-input boxes: voice, barcode scan, text scan. Not usable as a real search input, because it keeps its own text state and ignores `value` updates (which breaks clear and suggestions) and only animates while unfocused. Patched to animate Devanagari by word, not code point. Static when Home isn't focused or Reduce Motion is on.
- `otp-input` → sign-in modal (`app/src/app/sign-in.tsx`): 6-digit email or mobile OTP entry in the sign-in/sign-up flow. Use `otpCount={6}`, `enableAutoFocus`, compact boxes (`inputWidth` 42, `inputHeight` 52) to fit 360dp screens, themed colors passed explicitly (`fieldBackground`, `fieldForeground`, `accent`, `danger`, `border`), `errorMessage=""` (show the error copy in a `Notice` below, because the vendored shake-and-clear effect resets the code after 1 s).
- Not vendored on purpose (kept out after audit): `accordion` (product specs should stay visible), `gradient-avatar` (flat accent initials instead of gradient mesh, for low-end Android performance) and `squircle-view` (lists/cards use plain `View` + `borderCurve`).

- **Colors:** every palette comes from `app/src/theme/reacticx.ts`, which maps our tokens onto each component (switch on = `accent`, tabs = `segment` pill on `fieldBackground`, alerts = tinted `danger`/`success`/`accent`). The `theme` prop is optional and defaults to the app scheme. Don't edit the hex values in the components' `const.ts`; they are no longer used.
- **Fonts:** all text styles use Geist families (`fontFamilies[...]`).
- **Performance changes vs upstream:**
  - The dialog has no `expo-blur` (only the themed scrim).
  - The list uses a plain `View` with `borderCurve: "continuous"` instead of the Skia `SquircleView`.
  - The avatar fallback is a flat accent tint instead of a gradient mesh.
  - Shared values are written with `.set()` (React Compiler safe).
- Where they are used:
  - **Dialog:** accept an offer, the handover code after a quick-buy, sign out.
  - **Notice (on Alert):** unverified/status notices and form errors (sign-in OTP errors, onboarding errors, wrong OTP). Inline only — no shadows.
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
