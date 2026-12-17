# Spare Setu — Feature Checklist

Source: [`FEATURE.md`](./FEATURE.md) · Audited against the codebase on 15 Dec 2026 (app localization re-verified on-device the same day).

**Legend:** ✅ done · 🟡 partially done / backend only / foundation exists · ⬜ not started

## Progress at a glance

| Version | ✅ Done | 🟡 Partial | ⬜ Not started | Total |
|---|---:|---:|---:|---:|
| V1 — Core request flow | 34 | 0 | 0 | 34 |
| V2 — Snap and Speak AI | 0 | 2 | 9 | 11 |
| V3 — Inventory and Smart Match | 7 | 5 | 0 | 12 |
| V4 — Substitute Finder | 0 | 1 | 8 | 9 |
| Later (pitch slide) | 1 | 1 | 3 | 5 |
| **Total** | **42** | **9** | **20** | **71** |

**Bottom line:** the V1 request flow now works from the app on both phones (post request with photo/voice → supplier inbox → quote → accept → track order), with push registration, in-app notifications, buyer/supplier intent at setup, and inventory management (list/search, add/edit, sold, scan/OCR → review). What remains is V2 AI request drafting, the V3 five-best-first alerting/AI extraction, and V4 substitute finder.

---

## V1 — Core request flow

**Done when:** a request sent from one phone is answered and confirmed using a second phone. → ✅ Works end-to-end from the app on both phones.

### Accounts and setup

- [x] ✅ Email sign-up / sign-in with email verification — `app/src/app/sign-in.tsx`, Better Auth
- [x] ✅ Business type at setup: factory / dealer / distributor / repair shop — `app/src/app/onboarding.tsx`
- [x] ✅ Business name, address, phone and GPS location captured before buying — `POST /v1/businesses`
- [x] ✅ Buyer/Supplier role chosen at sign-up — onboarding asks "Buy parts / Sell parts / Buy and sell" (sets `acceptsRequests` on `POST /v1/businesses`), and Account has a "Receive quote requests" switch backed by `PATCH /v1/businesses/me`

### Buyer request

- [x] ✅ Text request: part name, quantity, notes — `app/src/app/(tabs)/request.tsx`
- [x] ✅ Urgency: Line down / Urgent / Planned, with different alert radius and expiry
- [x] ✅ Part number, brand, "equivalent part OK" toggle
- [x] ✅ Instant nearby in-stock matches returned when the request is posted — `POST /v1/requests` → `inStockNearby`
- [x] ✅ Photo on a request — request form uploads `request_image` media and request detail shows a gallery
- [x] ✅ Voice note on a request — request form records and uploads one `request_audio` note; detail plays it inline

### Alerts

- [x] ✅ Supplier routing: stock matches first, then category/brand dealers by distance — `backend/src/modules/requests.ts`
- [x] ✅ In-app notification row + Expo push + line-down email fan-out — `backend/src/lib/notify.ts`
- [x] ✅ Push token registration from the app — `usePushRegistration` registers the Expo token after sign-in and removes it on sign-out
- [x] ✅ Notification list / bell screen — Home bell with unread badge → `app/src/app/notifications.tsx`, backed by `/v1/me/notifications` and mark-read

### Supplier reply

- [x] ✅ Quote API: price, condition, ETA, warranty, payment terms, delivery fee — `backend/src/modules/quotes.ts`
- [x] ✅ "Have alternative" flag (`isEquivalent`) with buyer opt-in
- [x] ✅ "Don't have it" decline with reason — `POST /v1/requests/:id/decline`
- [x] ✅ Supplier incoming-requests inbox screen — `app/src/app/incoming.tsx` lists routed requests with unread/new counts
- [x] ✅ Supplier request detail screen — `requests/[id].tsx` renders the supplier view (hides budget and exact location) with quote actions
- [x] ✅ Supplier reply form screen — `app/src/app/quote/[id].tsx` submits quotes and request detail supports withdraw/decline

### Buyer compare and confirm

- [x] ✅ Offers list, fastest first, one-tap accept — `app/src/app/requests/[id].tsx`
- [x] ✅ Handover code shown once after accepting
- [x] ✅ Order status timeline: placed → confirmed → ready for pickup / out for delivery → delivered → completed — `app/src/app/orders/[id].tsx`
- [x] ✅ Edit request, widen radius, cancel request — `PATCH /v1/requests/:id`, `POST /:id/widen`, `POST /:id/cancel`

### Device permissions and access

- [x] ✅ Camera screen + permission — opened from the request form and stock item form via the capture store
- [x] ✅ Voice recorder screen + permission — opened from the request form; recording returns and attaches as a voice note
- [x] ✅ Push notification permission prompt — `app/src/lib/notifications/use-notifications.ts`
- [x] ✅ Buyer sees only their own requests/replies; supplier view is redacted — `supplierCanSee()`
- [x] ✅ Per-member role permissions (owner, admin, procurement, maintenance, store keeper, sales, viewer)

### Backend data

- [x] ✅ Tables for users, requests, responses (quotes), orders — plus catalog, inventory, media, notifications, messaging, disputes, reviews
- [x] ✅ Storage for photos and audio — ImageKit photos plus private `request_audio` uploads (≤10 MB, one per request) with signed URLs
- [x] ✅ Actions: create request, list requests, reply, confirm, update status
- [x] ✅ Push alert on new request and new reply — backend sends and the app registers its Expo push token after sign-in
- [x] ✅ Access rules so a buyer sees only their own requests and replies

---

## V2 — Snap and Speak AI

**Done when:** a photo of a bearing box and a Hindi voice note produce a correct, editable request. → ⬜ Not met.

- [ ] ⬜ Voice in Marathi, Hindi or English becomes text — no speech-to-text integration anywhere
- [ ] ⬜ AI reads photo + voice note and fills part type, brand, part number, size, urgency — no AI provider/function in the backend
- [ ] ⬜ AI asks for missing details (e.g. a clearer photo of the number)
- [ ] 🟡 Buyer checks and edits before sending — the manual request form is editable, but there is no AI summary to review
- [ ] ⬜ "Analysing…" loading state
- [ ] ⬜ Editable summary card with uncertain fields highlighted
- [ ] ⬜ Follow-up question prompt
- [ ] ⬜ Server function that sends photo + audio to the AI and returns fixed JSON
- [ ] ⬜ AI key kept on the server, never in the app
- [ ] 🟡 Fall back to the manual form if AI fails or is slow — manual form exists; no AI path to fall back from
- [ ] ⬜ Done-when test: bearing box photo + Hindi voice → correct editable request

---

## V3 — Supplier inventory and Smart Match

**Done when:** a scanned register page adds items, and a matching request reaches that supplier first. → 🟡 The app intake flow works (scan/OCR → editable review → save); five-best-first alerting is still pending on the backend.

- [x] ✅ Add stock by photographing a part, box, bill or register — `/scan?for=inventory` collects label codes and `/ocr?for=inventory` reads register lines into editable stock drafts
- [x] ✅ Supplier confirms details and quantity before saving — `/inventory/review` edits draft rows before saving; `/inventory/new` and `[id]` validate details and photos
- [x] ✅ Mark items as sold and show last updated date — `/inventory/[id]` has sold-out/relist actions, "Still in stock" confirm, and last-confirmed freshness
- [ ] 🟡 Alert the five best suppliers first, then widen if nobody replies — recipients are ranked, but broadcast goes to all matches (up to 60) at once; widen is manual
- [x] ✅ Inventory list with search — `app/src/app/inventory/index.tsx` lists stock with search, status/needs-check filters, pagination and confirm-all
- [x] ✅ Scan screen + editable review list for multiple items — scan accumulates multiple codes and OCR parses lines into the review list
- [x] ✅ Sold and edit buttons — stock detail actions plus the shared add/edit form
- [x] ✅ Inventory table: supplier, part type, brand, part number, size, quantity, condition, updated date — `backend/src/db/schema/domain.ts`
- [ ] 🟡 AI extraction function for scans (parse OCR lines into stock fields) — heuristic line parser (`src/lib/inventory-parse.ts`) extracts name, part number, quantity and price; no AI model yet
- [ ] 🟡 Match score from stock match, distance and past reply speed — score uses stock, distance, freshness, trust; reply speed is computed but not scored
- [ ] 🟡 Timer or manual "widen search" — manual endpoint exists (and buyer can widen from the request screen); no timer/auto-widen
- [ ] 🟡 Done-when test: scanned register adds items; matching request reaches that supplier first — app flow is ready; five-best-first ordering still needed for the "first" part

---

## V4 — Substitute Finder

**Done when:** an unavailable bearing shows at least one verified alternative. → ⬜ Not met.

- [ ] 🟡 Suggest compatible bearings when the exact one is unavailable — catalog aliases / cross-brand equivalents and the `isEquivalent` quote flag exist; no bearing-dimension rules
- [ ] ⬜ Show why each matches: inner diameter, outer diameter, width, seal type
- [ ] ⬜ Require technician approval before ordering
- [ ] ⬜ Comparison card of required part and substitute
- [ ] ⬜ Warning text and approval button
- [ ] ⬜ Small, hand-checked bearing table from manufacturer catalogues
- [ ] ⬜ Rule-based matching on dimensions and seal type, with AI only explaining the result
- [ ] ⬜ Record of who approved
- [ ] ⬜ Done-when test: unavailable bearing shows at least one verified alternative

---

## Later (pitch slide only)

- [ ] ⬜ WhatsApp or SMS alerts for suppliers without the app
- [ ] ⬜ Delivery rider booking and live tracking — only an `out_for_delivery` order status exists
- [x] ✅ Verified businesses and ratings — built early: KYB verification workflow + order reviews and rating averages
- [ ] 🟡 Payments — offline payment status is recorded on orders; no payment gateway
- [ ] ⬜ Predicting which spares a factory should keep in stock

---

## Built beyond the plan (already in the repo)

These are not in FEATURE.md but exist today, mostly backend-first:

- ✅ Guest-first storefront: browse categories, search with autocomplete/trending, filters and sort, product detail, cart, checkout — `app/src/app/(tabs)/`, `app/src/components/shop/`
- ✅ Public browse API with server-side cart re-pricing and per-line issues — `backend/src/modules/browse.ts`
- ✅ Catalog: brands, parts, aliases/cross-references, fuzzy part-number search
- ✅ KYB: GSTIN checksum validation, PAN derivation, documents, verification workflow, public business profiles — with an app screen for document upload and submission (`app/src/app/verification.tsx`)
- ✅ Inventory API: create/list/edit, freshness confirm, CSV import (sync + async jobs, with an app screen at `app/src/app/inventory/import.tsx`), nearby stock search
- ✅ Orders: handover code, GST invoice attachment, offline payment status, reviews, disputes (raise + status in the app), 48 h auto-complete
- ✅ Messaging API: threads and messages with contact-info masking until an order exists — with app screens for the threads list and chat (`app/src/app/messages/`), reachable from request detail and the account menu
- ✅ Notifications backend: in-app rows, Expo push, email, unread count, push-token pruning
- ✅ Admin API: verifications, disputes, reports, categories, part/brand verification, metrics, audit log
- ✅ Media via ImageKit: signed uploads, public/private purposes, access checks
- ✅ On-device barcode/QR scan → prefilled search or multi-label stock intake — `app/src/app/scan.tsx`
- ✅ On-device OCR with PP-OCRv6 → text search/copy or stock register review — `app/src/app/ocr.tsx`
- ✅ Inventory management in the app: list/search/filters, add/edit with photos, sold/relist, freshness confirm, delete/archive — `app/src/app/inventory/`
- ✅ Notifications screen with unread badge, mark-read, and push-token registration — `app/src/app/notifications.tsx`, `app/src/lib/notifications/`
- ✅ App localization — full UI in English, Marathi and Hindi (`en`/`mr`/`hi`): per-app language picker (Account → Language) with *Match device* default, persisted choice, Noto Sans Devanagari fonts (correct weights per platform), and `Intl` money/date/number formatting — `app/src/lib/i18n/`, `app/src/theme/fonts.ts`, `docs/localization.md`. Verified on-device 15 Dec: switching re-translates every screen (whole tree remounts on locale change with a loading overlay), and Devanagari renders at the right weight on Android. Server/user data (part/brand/category/seller names) stays as entered — not translated.
- ✅ Design system, light/dark theme, MMKV storage, React Query, seed demo accounts/data, backend tests

> Note: some areas are still API-only (admin). It works but has no screen yet.

---

## What to build next (demo blockers, in order)

1. **V2 Snap and Speak** — server AI function, "Analysing" state, editable summary card, follow-up prompt, manual fallback.
2. **Five-best-first alerting + timed widen** — finish the Smart Match behaviour described in the plan.
3. **V4 bearing table + substitute comparison + technician approval** — the last demo feature.
4. **AI extraction for scans** — replace the heuristic OCR line parser with model-backed field extraction.
