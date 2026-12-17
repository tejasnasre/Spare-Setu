# App structure (MVP)

Who it's for: maintenance engineers and purchase officers at SME factories, plus dealers. They are often on a cheap Android phone with weak network and need a part fast. So the app copies the **layout** of a store app (search on top, one big action, category grid, bottom tabs) but uses our own design system (docs/design-system.md). Every main job is no more than 2 taps from Home.

## Navigation (`src/app/_layout.tsx`)
Guest-first, like the e-DUKAAN app this layout is modelled on: there is no login wall. Signed-out users land straight in `(tabs)` and can browse categories, search, view product details and fill the cart. Top-level stack routes: `(tabs)`, `search`, `category/[id]`, `product/[id]`, `sign-in`, `account`, `onboarding`, `requests/[id]`, `requests/edit`, `orders/[id]`, `incoming`, `quote/[id]`, `inventory/index`, `inventory/new`, `inventory/[id]`, `inventory/review`, `notifications`, `camera`, `audio`, `scan`, `ocr`.

- `sign-in` is a modal route (sign in / create account via email and a 6-digit code, `sendVerificationOtp` then `signIn.emailOtp`; new emails create the account on verify). `onboarding` is a 3-step wizard: (1) how you'll use Spare Setu — buy/sell/both, business type, structure; (2) business details — legal name, optional GSTIN, address, city, pincode; (3) contact & location — your name (saved with `updateUser`), phone, email, GPS card, terms. "Sell/both" sets `acceptsRequests` so nearby buyers' requests route to it. `account` is top-level too: signed out it shows a welcome + appearance setting; signed in it shows business, verification, seller counters, notifications, a "Receive quote requests" switch (`PATCH /v1/businesses/me`), theme, sign out with a `ConfirmDialog` (`/v1/businesses/mine`, `/v1/me/dashboard`).
- Signed-in/business routes sit behind `Stack.Protected guard={viewer.ready}` and still render their own signed-out prompt when reached via deep links.
- Status bar is painted brand amber at the root: SDK 58 `expo-status-bar` has no background-colour prop and Android edge-to-edge ignores the native bar colour, so `_layout.tsx` renders an accent strip over the top safe-area inset with dark (`style="dark"`) icons — readable on photos and in both colour schemes.
- Gates live inside screens, not the router: the Request and Orders tabs show a sign-in prompt (with "Keep browsing") when signed out. In Cart, Proceed goes to `sign-in` when signed out, or to `onboarding` when signed in without a business (minimum KYB across 3 steps: intent/type/structure, legal name/address/GSTIN/pincode, contact name/phone/email/GPS; `POST /v1/businesses`, then `organization.setActive`), otherwise it checks out.
- Browse/search/product/cart-price APIs under `/v1/browse/*` are public and need no auth; only checkout needs a signed-in business.

The acting business id is sent as `X-Organization-Id` by `src/lib/api.ts`.

## Tabs (`src/app/(tabs)/`)
| Tab | Purpose | API |
|---|---|---|
| Home | Search bar, location row, category tiles, "Machine down?" hero, notification bell with unread badge, supplier shortcuts (requests for you, My stock), shelves (new in stock, brands, sellers) | `/v1/browse/featured`, `/v1/browse/categories`, `/v1/browse/brands`, `/v1/browse/trending`, `/v1/me` |
| Categories | Full category grid with live stock counts → `category/[id]` listing browser | `/v1/browse/categories`, `/v1/browse/items` |
| Request | One required field (part name), urgency chips, optional PN, brand, qty, notes, attached photos and one voice note. Signed out: sign-in prompt. | `POST /v1/requests`, media uploads |
| Cart | Guest cart grouped by seller, re-priced by the server before checkout, sticky total bar, login gate on Proceed | `POST /v1/browse/cart/price`, `POST /v1/orders/checkout` |
| Orders | Requests / Buying / Selling tabs, preselectable via `?tab=requests|buying|selling`. Signed out: sign-in prompt. | `/v1/requests`, `/v1/orders?side=` |

The bottom tab bar is role-wise (`src/app/(tabs)/_layout.tsx`, driven by the business's `acceptsRequests` from onboarding/Account): guests and buyer-only businesses see Home · Categories · Request · Cart · Orders; businesses that accept quote requests instead see Home · Inbox · Request · Stock · Orders (Inbox carries a new-requests badge). Hidden tabs keep their routes, so Categories/Cart remain reachable from Home tiles, search, the "Machine down?" hero and product pages. `inbox`/`stock` tabs reuse the `/incoming` and `/inventory` screens via thin wrapper files in `(tabs)/`.

The bar itself is custom (`src/components/tab-bar.tsx`, passed as `tabBar`): a compact amber bar (SVG outline: rounded top corners plus a smooth curved notch, no hard edges) with a short black tab hanging from the top edge that slides to the active tab (240 ms ease-out, no spring), and Request as a raised black disc resting in that notch, because posting a request is the app's one big action. There are no ripples or shadows. Feedback is a small press dip (no bounce) plus a selection haptic. Badges are black with white numbers. The bar stays amber in dark mode too. The disc rises `TAB_BAR_OVERHANG` above the bar, so sticky bottom bars inside tab screens (for example Cart's checkout bar) must pad by it and leave the bottom inset to the tab bar.

Top-level `search` (`src/app/search.tsx`) holds recent + trending searches, live suggestions, then results in the shared listing browser (`src/components/shop/listing-browser.tsx`: grid, Sort/Filter bar, two-pane filter screen); empty results offer a prefilled request. `product/[id]` shows the image carousel (Amazon-style fixed square white stage shared by all slides so swiping never shifts the content below; photos are `contain`-fitted and centered large in the stage with white space top/bottom or sides — never cropped or distorted; dot + counter overlays, and tapping a photo opens a full-screen viewer with Previous/Next), price + GST facts, stock/HSN chips, seller card, other sellers for the same part, specs, similar items and a sticky add-to-cart bar (`/v1/browse/items/:id`).

Request detail is a discriminated union by view: buyers see offers (fastest first) with one-tap accept, reject, edit/widen/cancel the request; suppliers see the redacted request plus their own quote and can withdraw it or decline with a reason. Quote submission lives at `/quote/[id]`. The handover code is shown once, right after accepting. Order detail shows a status timeline, the counterparty and the GST breakdown.

Supplier surfaces: Home shortcuts and Account rows lead to `/incoming` (routed requests), `/inventory` (stock list with search, status chips, "needs check" filter, confirm-all freshness and pagination), `/inventory/new`, `/inventory/[id]` (edit, photos, sold/relist, confirm, archive/delete) and `/inventory/review` (editable scan/OCR drafts). `/scan?for=inventory` collects multiple label codes and `/ocr?for=inventory` parses register lines into drafts for review.

Notifications: `/notifications` lists the paginated feed with unread badge, "Mark all read" and per-row deep links. The bell sits on Home for signed-in users; unread count comes from `/v1/me`; push registration and sign-out cleanup live in `src/lib/notifications/`.

## Data
Server data goes through React Query (`src/lib/queries.ts`, staleTime 30 s). Response types are in `src/lib/types.ts`. Money is paise, formatted by `rupees()` in `src/lib/format.ts`. Guest cart, recent searches, recently viewed and location persist on-device (`src/stores/cart.ts`, `src/stores/browse.ts`); the cart survives sign-in and is re-priced server-side at checkout. A lightweight non-persisted capture store passes camera/audio results back to the calling form, and an inventory-draft store holds scanned/OCR rows until reviewed.

## Not built yet
CSV import UI, KYB document upload, chat/messaging, disputes/reviews UI, admin screens, AI photo+voice request draft (V2), five-best-first alerting and timed widen, AI extraction for scans, and V4 substitute finder.
