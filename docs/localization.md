# Localization (app)

The mobile app ships in **English (`en`), Marathi (`mr`) and Hindi (`hi`)** following the
Expo localization guide: [`expo-localization`](https://docs.expo.dev/guides/localization/)
for device locale + [`i18n-js`](https://docs.expo.dev/guides/localization/#translating-an-app)
for strings.

## How it works

- **Strings** live in `app/src/lib/i18n/translations/{en,mr,hi}.ts`, nested by screen/feature.
  `en.ts` is the source of truth; `mr.ts`/`hi.ts` are typed as `typeof en` (widened), so a
  missing key in any language is a **compile error**. Interpolation is i18n-js style:
  `"Place %{count} orders · %{total}"`. Placeholder names must match across languages
  (checked by typecheck review + parity script).
- **In code**: `const tr = useTranslation()` then `tr("account.title")`. (Screens already use
  `t` for the theme, hence `tr`.) Non-React code (lib errors, `format.ts`) uses the
  synchronous `translate()` export, which re-resolves the locale on every call.
- **Locale selection**: Account → Language offers *Match device* (default; uses
  `expo-localization`'s `useLocales()`, so OS changes on Android re-render the app) or a fixed
  English / मराठी / हिन्दी. The choice persists in the settings store (MMKV, v2 migration).
- **Switching re-translates everything**: strings come from a stable `translate()` fn reading a
  global `i18n.locale`, so a store-driven re-render alone doesn't reliably re-translate every
  *already-mounted* screen (a focused screen can keep stale strings). `RootLayout` therefore
  keys the navigation tree on the effective locale (`<Gate key={locale}>` inside `LocaleGate`,
  `src/app/_layout.tsx`): changing language remounts the whole tree so all screens re-render at
  once. The remount takes a beat, so a brief spinner paints over the old UI first; Expo Router
  keeps the current route across the remount.
- **Per-app system language**: the `expo-localization` config plugin declares
  `supportedLocales: { ios: [en, mr, hi], android: [en, mr, hi] }` in `app.json`, so users can
  also pick the language per-app in OS settings. That — plus the Noto Sans Devanagari fonts —
  needs a **native rebuild** (`eas build` / prebuild); it is not an OTA-only change.
- **Dates/numbers/money** use `Intl` with `en-IN` / `mr-IN` / `hi-IN` (`src/lib/format.ts`:
  `rupees`, `num`, `km`, `eta`, `ago`, `shortDate`). Devanagari digits/months come from ICU.
- **Fonts**: Geist has no Devanagari glyphs. For `mr`/`hi`, text renders in the bundled
  *Noto Sans Devanagari* (OFL, `app/assets/font/NotoSansDevanagari/`, weights 400–800) via
  `fontFamilyForWeight(weight, devanagari)` in `src/theme/fonts.ts`. `Text`, `Input`, the tab
  bar and the shared List/Switch/Dialog/Alert/Tabs primitives apply it.
  - **Naming gotcha (per-platform family strings)**: the Noto files are named by weight number
    (`NotoSansDevanagari-700.ttf`) but their internal PostScript name is
    `NotoSansDevanagari-Bold`. `expo-font` resolves custom fonts by **PostScript name on iOS**
    but by **file name on Android**, so `devanagariFontFamilies` is a `Platform.select` — `-400…-800`
    on Android, `-Regular…-ExtraBold` elsewhere. Without the split, Android can't find the
    weighted families and Marathi/Hindi fall back to the system font at regular weight (text
    looks un-bold). Geist isn't affected because its file names already equal their PostScript
    names.
- **Native metadata** (app name + camera/mic permission text): `app/locales/{mr,hi}.json`
  referenced from `app.json` `expo.locales`, with `CFBundleAllowMixedLocalizations: true`.
- **Not localized**: server/user data (part titles, brand/category/seller/business names,
  spec keys from the catalog), the brand name "Spare Setu", and example placeholders that are
  formats (GSTIN `27ABCDE1234F1Z5`, phone `98xxxxxxxx`). Stored enum *values* (units,
  statuses) stay English on the wire; only their display labels are translated
  (`unitLabel`, `orderStatusLabel`, `requestStatusLabel`, `inventoryStatusLabel`,
  `conditionLabel`, `urgencyLabel` in `format.ts`).

## Adding a string

1. Add the key to `en.ts` (and the same key to `mr.ts`/`hi.ts` — typecheck enforces this).
2. Use `tr("namespace.key")` in the screen; call `useTranslation()` in every component that
   renders it so it re-renders on language change. For data defined at module level
   (label maps), store the translation *key* and call `tr(key)` at render time.
3. Run `bunx tsc --noEmit` and `bunx expo lint` in `app/`.
