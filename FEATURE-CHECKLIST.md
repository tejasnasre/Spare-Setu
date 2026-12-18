# Spare Setu — Feature Checklist

Source: [`FEATURE.md`](./FEATURE.md) · Audited against the codebase on 15 Dec 2026 (app localization re-verified on-device the same day).

**Legend:** ✅ done · 🟡 partially done / backend only / foundation exists · ⬜ not started

## Progress at a glance

| Version | ✅ Done | 🟡 Partial | ⬜ Not started | Total |
|---|---:|---:|---:|---:|
| V1 — Core request flow | 34 | 0 | 0 | 34 |
| V2 — Snap and Speak AI | 11 | 0 | 0 | 11 |
| V3 — Inventory and Smart Match | 12 | 0 | 0 | 12 |
| V4 — Substitute Finder | 9 | 0 | 0 | 9 |
| Later (pitch slide) | 5 | 0 | 0 | 5 |
| **Total** | **71** | **0** | **0** | **71** |

**Bottom line:** every checklist feature is done. The V1 request flow works from the app on both phones (post request with photo/voice → supplier inbox → quote → accept → track order), V2 Snap and Speak AI drafting is in, V3 inventory + Smart Match (AI register extraction, five-best-first alert waves, auto-widen, reply-speed scoring) is done, V4 Substitute Finder (hand-checked bearing table, rule-based dimension/seal matching, comparison card, technician approval with approver record) is done, and Later has SMS fallback, delivery rider booking + live tracking, env-gated Razorpay online payments, and heuristic stock recommendations for factories and dealers.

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

**Done when:** a photo of a bearing box and a Hindi voice note produce a correct, editable request. → ✅ Met (verified with mocked Gemini provider; live provider calls blocked from the build shell).

- [x] ✅ Voice in Marathi, Hindi or English becomes text — Gemini multimodal `POST /v1/ai/request-draft` transcribes the voice note (`transcript`, original language) while reading the photo; on-device Whisper search remains for storefront search
- [x] ✅ AI reads photo + voice note and fills part type, brand, part number, size, urgency — `backend/src/lib/ai.ts` `extractRequestDraft` + fixed JSON schema, `backend/src/modules/ai.ts`
- [x] ✅ AI asks for missing details (e.g. a clearer photo of the number) — `followUpQuestion` + `uncertain` field flags, default follow-up logic in `normalizeRequestDraft`
- [x] ✅ Buyer checks and edits before sending — editable AI draft summary card and full manual form in `app/src/app/(tabs)/request.tsx`
- [x] ✅ "Analysing…" loading state — spinner card while uploading and calling the AI
- [x] ✅ Editable summary card with uncertain fields highlighted — per-field "Please check this field" markers on the draft card
- [x] ✅ Follow-up question prompt — warning notice with "Take a clearer photo" shortcut
- [x] ✅ Server function that sends photo + audio to the AI and returns fixed JSON — `POST /v1/ai/request-draft`, normalised to `RequestDraft`
- [x] ✅ AI key kept on the server, never in the app — `GEMINI_API_KEY` read only in `backend/src/config/env.ts`; app calls our endpoint
- [x] ✅ Fall back to the manual form if AI fails or is slow — 503 `AI_UNAVAILABLE` + 32 s client timeout leave the manual form active with a notice
- [x] ✅ Done-when test: bearing box photo + Hindi voice → correct editable request — mocked-provider test in `backend/tests/ai.test.ts` (image + audio inline parts, Hindi transcript, 6205-2RS draft)

---

## V3 — Supplier inventory and Smart Match

**Done when:** a scanned register page adds items, and a matching request reaches that supplier first. → ✅ Met.

- [x] ✅ Add stock by photographing a part, box, bill or register — `/scan?for=inventory` collects label codes and `/ocr?for=inventory` reads register lines into editable stock drafts
- [x] ✅ Supplier confirms details and quantity before saving — `/inventory/review` edits draft rows before saving; `/inventory/new` and `[id]` validate details and photos
- [x] ✅ Mark items as sold and show last updated date — `/inventory/[id]` has sold-out/relist actions, "Still in stock" confirm, and last-confirmed freshness
- [x] ✅ Alert the five best suppliers first, then widen if nobody replies — wave 1 alerts top 5 (`dispatchWave`, `request_recipient.wave`, `part_request.waveCount`), sweeper widens automatically (line-down 10 min, urgent 30 min, planned 2 h, up to wave 4/150 km) and manual widen alerts the next wave of up to 20
- [x] ✅ Inventory list with search — `app/src/app/inventory/index.tsx` lists stock with search, status/needs-check filters, pagination and confirm-all
- [x] ✅ Scan screen + editable review list for multiple items — scan accumulates multiple codes and OCR parses lines into the review list
- [x] ✅ Sold and edit buttons — stock detail actions plus the shared add/edit form
- [x] ✅ Inventory table: supplier, part type, brand, part number, size, quantity, condition, updated date — `backend/src/db/schema/domain.ts`
- [x] ✅ AI extraction function for scans (parse OCR lines into stock fields) — `POST /v1/ai/inventory-parse` returns normalised stock rows (title, part number, brand, qty, price in paise); OCR screen uses it with local heuristic fallback (`app/src/lib/inventory-parse.ts`)
- [x] ✅ Match score from stock match, distance and past reply speed — `matching.ts` score is 0.50 text + 0.20 distance + 0.10 freshness + 0.10 trust + 0.10 reply-speed (`medianResponseMinutes`)
- [x] ✅ Timer or manual "widen search" — manual `POST /v1/requests/:id/widen` (next wave up to 20) plus sweeper auto-widen timer; buyer request screen shows alert count and widen dialog
- [x] ✅ Done-when test: scanned register adds items; matching request reaches that supplier first — e2e checks dealer stock match appears in inbox in wave 1 and recipients ≤ 5; AI register parse tests in `backend/tests/ai.test.ts`

---

## V4 — Substitute Finder

**Done when:** an unavailable bearing shows at least one verified alternative. → ✅ Met.

- [x] ✅ Suggest compatible bearings when the exact one is unavailable — `GET /v1/requests/:id/substitutes` combines catalog cross-references/aliases, catalog specs and table seal/dimension alternatives; buyer request screen shows `SubstituteFinderCard`
- [x] ✅ Show why each matches: inner diameter, outer diameter, width, seal type — `SubstituteComparisonRows` table + seal-explanation copy on substitute cards and quote cards
- [x] ✅ Require technician approval before ordering — `acceptQuote` blocks substitute/equivalent quotes with `409 TECHNICIAN_APPROVAL_REQUIRED` until a maintenance/owner/admin member approves via `POST /v1/quotes/:id/approve-substitute`
- [x] ✅ Comparison card of required part and substitute — required-vs-substitute table (bore, OD, width, seal) with match indicators in `app/src/components/shop/substitutes.tsx`
- [x] ✅ Warning text and approval button — warning notice + "Approve substitute" dialog/button on quote cards and comparison card warnings
- [x] ✅ Small, hand-checked bearing table from manufacturer catalogues — `backend/src/lib/bearings.ts` 6000/6200/6300 series dimensions (ISO 15, SKF/FAG catalogues)
- [x] ✅ Rule-based matching on dimensions and seal type, with AI only explaining the result — deterministic `compareBearing`/`evaluateQuoteSubstitute`; `POST /v1/substitutes/explain` asks Gemini only to explain verified facts (503 fallback keeps rule copy)
- [x] ✅ Record of who approved — quote approval fields (`substituteApprovedByName`/`Role`/`At`/`Note`) and immutable `order.substituteApproval` snapshot shown on order detail
- [x] ✅ Done-when test: unavailable bearing shows at least one verified alternative — `backend/tests/bearings.test.ts`, mocked AI test in `backend/tests/ai.test.ts`, and e2e in `backend/tests/e2e.test.ts`; documented in `docs/substitute-finder.md`

---

## Later (pitch slide only)

- [x] ✅ WhatsApp or SMS alerts for suppliers without the app — `notifyOrg()` sends a Brevo transactional SMS to the business contact phone when no member has a registered push token; wired to request alert waves (new/line-down) and orders placed (`backend/src/lib/sms.ts`, `docs/notifications.md`)
- [x] ✅ Delivery rider booking and live tracking — seller books rider (moves confirmed order to `out_for_delivery`), rider shares browser geolocation from tokenized `/track/:token` page, buyer/seller see rider details, live location, distance, timeline and Maps/share links; app order detail has booking/lifecycle dialogs and auto-refresh (`backend/src/lib/delivery.ts`, `backend/src/modules/delivery.ts`, `docs/delivery-tracking.md`)
- [x] ✅ Verified businesses and ratings — built early: KYB verification workflow + order reviews and rating averages
- [x] ✅ Payments — env-gated Razorpay gateway: buyer starts an online payment on order detail (checkout URL opened in browser), hosted `/pay/:token` checkout page, HMAC-verified checkout callback and signed webhooks mark the order paid idempotently; offline payment status recording remains for cash/credit (`backend/src/lib/payments.ts`, `backend/src/modules/payments.ts`, `docs/payments.md`)
- [x] ✅ Predicting which spares a factory should keep in stock — `GET /v1/inventory/recommendations` scores nearby requests (90 days), the business's own sales (180 days) and current stock gaps; app shows a suggestions card on My stock and a `/inventory/recommendations` screen with plain-language reasons and one-tap add/restock prefill (`backend/src/lib/recommendations.ts`, `docs/stock-recommendations.md`)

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

## What to build next

All 71 checklist items across V1–V4 and Later are complete. There are no open items on this list.
