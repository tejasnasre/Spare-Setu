# App structure (MVP)

Who it's for: maintenance engineers and purchase officers at SME factories, plus dealers. They are often on a cheap Android phone with weak network and need a part fast. So the app copies the **layout** of a store app (search on top, one big action, category grid, bottom tabs) but uses our own design system (docs/design-system.md). Every main job is no more than 2 taps from Home.

## Navigation gates (`src/app/_layout.tsx`)
`Stack.Protected` with three states:
1. Signed out → `(auth)/index` (sign in and sign up on one screen, email verification required)
2. Signed in, no business → `onboarding` (minimum KYB: type, legal name, optional GSTIN, address, phone, GPS; `POST /v1/businesses`, then `organization.setActive`)
3. Ready → `(tabs)` plus `requests/[id]`, `orders/[id]`, `camera`, `audio`

The acting business id is sent as `X-Organization-Id` by `src/lib/api.ts`.

## Tabs (`src/app/(tabs)/`)
| Tab | Purpose | API |
|---|---|---|
| Home | Search bar, "Machine down?" hero, shortcuts (Request, Photo, Voice, Orders), stats, categories, recent requests | `/v1/me/dashboard`, `/v1/meta/categories`, `/v1/requests` |
| Search | Debounced stock search, condition filter, quick-buy sheet (qty + pickup/delivery). Unpriced or empty results go to a prefilled request. | `/v1/inventory/search`, `POST /v1/orders` |
| Request | One required field (part name), urgency chips, optional PN, brand, qty and notes | `POST /v1/requests` |
| My Orders | Requests / Buying / Selling | `/v1/requests`, `/v1/orders?side=` |
| Account | Business, verification, seller counters, theme, sign out | `/v1/businesses/mine`, `/v1/me/dashboard` |

Request detail lists offers (fastest first) with one-tap accept. The handover code is shown once, right after accepting. Order detail shows a status timeline, the counterparty and the GST breakdown.

## Data
Server data goes through React Query (`src/lib/queries.ts`, staleTime 30 s). Response types are in `src/lib/types.ts`. Money is paise, formatted by `rupees()` in `src/lib/format.ts`.

## Not built yet
Seller flows (incoming inbox, quoting, inventory, CSV import), KYB document upload, notifications list, chat, photo/voice → request (the shortcuts open the existing camera/audio screens).
