# App structure (MVP)

Who it's for: maintenance engineers and purchase officers at SME factories, plus dealers. They are often on a cheap Android phone with weak network and need a part fast. So the app copies the **layout** of a store app (search on top, one big action, category grid, bottom tabs) but uses our own design system (docs/design-system.md). Every main job is no more than 2 taps from Home.

## Navigation (`src/app/_layout.tsx`)
Guest-first, like the e-DUKAAN app this layout is modelled on: there is no login wall. Signed-out users land straight in `(tabs)` and can browse categories, search, view product details and fill the cart. Top-level stack routes: `(tabs)`, `search`, `category/[id]`, `product/[id]`, `sign-in`, `account`, `onboarding`, `requests/[id]`, `orders/[id]`, `camera`, `audio`, `scan`, `ocr`.

- `sign-in` is a modal route (sign in / sign up on one screen, email verification required). `account` is top-level too: signed out it shows a welcome + appearance setting; signed in it shows business, verification, seller counters, theme, sign out (`/v1/businesses/mine`, `/v1/me/dashboard`).
- Gates live inside screens, not the router: the Request and Orders tabs show a sign-in prompt (with "Keep browsing") when signed out. In Cart, Proceed goes to `sign-in` when signed out, or to `onboarding` when signed in without a business (minimum KYB: type, legal name, optional GSTIN, address, phone, GPS; `POST /v1/businesses`, then `organization.setActive`), otherwise it checks out.
- Browse/search/product/cart-price APIs under `/v1/browse/*` are public and need no auth; only checkout needs a signed-in business.

The acting business id is sent as `X-Organization-Id` by `src/lib/api.ts`.

## Tabs (`src/app/(tabs)/`)
| Tab | Purpose | API |
|---|---|---|
| Home | Search bar, location row, category tiles, "Machine down?" hero, shelves (new in stock, brands, sellers) | `/v1/browse/featured`, `/v1/browse/categories`, `/v1/browse/brands`, `/v1/browse/trending` |
| Categories | Full category grid with live stock counts → `category/[id]` listing browser | `/v1/browse/categories`, `/v1/browse/items` |
| Request | One required field (part name), urgency chips, optional PN, brand, qty and notes. Signed out: sign-in prompt. | `POST /v1/requests` |
| Cart | Guest cart grouped by seller, re-priced by the server before checkout, sticky total bar, login gate on Proceed | `POST /v1/browse/cart/price`, `POST /v1/orders/checkout` |
| Orders | Requests / Buying / Selling. Signed out: sign-in prompt. | `/v1/requests`, `/v1/orders?side=` |

Top-level `search` (`src/app/search.tsx`) holds recent + trending searches, live suggestions, then results in the shared listing browser (`src/components/shop/listing-browser.tsx`: grid, Sort/Filter bar, two-pane filter screen); empty results offer a prefilled request. `product/[id]` shows the image pager, price + GST facts, stock/HSN chips, seller card, other sellers for the same part, specs, similar items and a sticky add-to-cart bar (`/v1/browse/items/:id`).

Request detail lists offers (fastest first) with one-tap accept. The handover code is shown once, right after accepting. Order detail shows a status timeline, the counterparty and the GST breakdown.

## Data
Server data goes through React Query (`src/lib/queries.ts`, staleTime 30 s). Response types are in `src/lib/types.ts`. Money is paise, formatted by `rupees()` in `src/lib/format.ts`. Guest cart, recent searches, recently viewed and location persist on-device (`src/stores/cart.ts`, `src/stores/browse.ts`); the cart survives sign-in and is re-priced server-side at checkout.

## Not built yet
Seller flows (incoming inbox, quoting, inventory, CSV import), KYB document upload, notifications list, chat, photo/voice → request (the shortcuts open the existing camera/audio screens). Barcode/QR scanning and OCR have entry points (docs/scanning.md); parsing OCR text into stock rows is still open.
