# Spare Setu — Feature Checklist

Source: [`FEATURE.md`](./FEATURE.md) · Audited against the codebase on 14 Dec 2026 (commit `48b25a9`).

**Legend:** ✅ done · 🟡 partially done / backend only / foundation exists · ⬜ not started

## Progress at a glance

| Version | ✅ Done | 🟡 Partial | ⬜ Not started | Total |
|---|---:|---:|---:|---:|
| V1 — Core request flow | 23 | 6 | 5 | 34 |
| V2 — Snap and Speak AI | 0 | 2 | 9 | 11 |
| V3 — Inventory and Smart Match | 1 | 7 | 4 | 12 |
| V4 — Substitute Finder | 0 | 1 | 8 | 9 |
| Later (pitch slide) | 1 | 1 | 3 | 5 |
| **Total** | **25** | **17** | **29** | **71** |

**Bottom line:** the buying side of V1 is demo-ready (post request → compare offers → accept → track order). The supplier side of V1 is missing in the app, so the two-phone demo still needs an API client or the supplier screens. V2 (AI) is not started. V3 is mostly backend. V4 is not started.

---

## V1 — Core request flow

**Done when:** a request sent from one phone is answered and confirmed using a second phone. → 🟡 Buyer half works end-to-end; supplier half has no app UI.

### Accounts and setup

- [x] ✅ Email sign-up / sign-in with email verification — `app/src/app/sign-in.tsx`, Better Auth
- [x] ✅ Business type at setup: factory / dealer / distributor / repair shop — `app/src/app/onboarding.tsx`
- [x] ✅ Business name, address, phone and GPS location captured before buying — `POST /v1/businesses`
- [ ] 🟡 Buyer/Supplier role chosen at sign-up — role is inferred from business type; no explicit buyer/supplier switch

### Buyer request

- [x] ✅ Text request: part name, quantity, notes — `app/src/app/(tabs)/request.tsx`
- [x] ✅ Urgency: Line down / Urgent / Planned, with different alert radius and expiry
- [x] ✅ Part number, brand, "equivalent part OK" toggle
- [x] ✅ Instant nearby in-stock matches returned when the request is posted — `POST /v1/requests` → `inStockNearby`
- [ ] 🟡 Photo on a request — backend supports `request_image` media + `mediaIds`; the request form has no attach button
- [ ] ⬜ Voice note on a request — recorder screen exists, but no request-audio upload purpose or attachment field

### Alerts

- [x] ✅ Supplier routing: stock matches first, then category/brand dealers by distance — `backend/src/modules/requests.ts`
- [x] ✅ In-app notification row + Expo push + line-down email fan-out — `backend/src/lib/notify.ts`
- [ ] ⬜ Push token registration from the app — `getExpoPushToken()` exists but is never sent to `POST /v1/me/push-tokens`
- [ ] ⬜ Notification list / bell screen — backend `GET /v1/me/notifications` exists; Account only shows counters

### Supplier reply

- [x] ✅ Quote API: price, condition, ETA, warranty, payment terms, delivery fee — `backend/src/modules/quotes.ts`
- [x] ✅ "Have alternative" flag (`isEquivalent`) with buyer opt-in
- [x] ✅ "Don't have it" decline with reason — `POST /v1/requests/:id/decline`
- [ ] ⬜ Supplier incoming-requests inbox screen — `GET /v1/requests/incoming` exists, no app screen
- [ ] 🟡 Supplier request detail screen — backend supplier view exists (hides budget and exact location); no app screen
- [ ] ⬜ Supplier reply form screen

### Buyer compare and confirm

- [x] ✅ Offers list, fastest first, one-tap accept — `app/src/app/requests/[id].tsx`
- [x] ✅ Handover code shown once after accepting
- [x] ✅ Order status timeline: placed → confirmed → ready for pickup / out for delivery → delivered → completed — `app/src/app/orders/[id].tsx`
- [x] ✅ Edit request, widen radius, cancel request — `PATCH /v1/requests/:id`, `POST /:id/widen`, `POST /:id/cancel`

### Device permissions and access

- [ ] 🟡 Camera screen + permission — `app/src/app/camera.tsx` built, but currently no entry point in the UI
- [ ] 🟡 Voice recorder screen + permission — `app/src/app/audio.tsx` built, but currently no entry point in the UI
- [x] ✅ Push notification permission prompt — `app/src/lib/notifications/use-notifications.ts`
- [x] ✅ Buyer sees only their own requests/replies; supplier view is redacted — `supplierCanSee()`
- [x] ✅ Per-member role permissions (owner, admin, procurement, maintenance, store keeper, sales, viewer)

### Backend data

- [x] ✅ Tables for users, requests, responses (quotes), orders — plus catalog, inventory, media, notifications, messaging, disputes, reviews
- [ ] 🟡 Storage for photos and audio — ImageKit photos are done; audio is only allowed for chat attachments, not requests
- [x] ✅ Actions: create request, list requests, reply, confirm, update status
- [x] ✅ Push alert on new request and new reply — backend sends; on-device delivery blocked by missing token registration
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

**Done when:** a scanned register page adds items, and a matching request reaches that supplier first. → ⬜ Not met.

- [ ] 🟡 Add stock by photographing a part, box, bill or register — barcode scanner and on-device OCR screens exist; no inventory-intake pipeline
- [ ] ⬜ Supplier confirms details and quantity before saving
- [ ] 🟡 Mark items as sold and show last updated date — backend status + `lastConfirmedAt`; no UI
- [ ] 🟡 Alert the five best suppliers first, then widen if nobody replies — recipients are ranked, but broadcast goes to all matches (up to 60) at once; widen is manual
- [ ] 🟡 Inventory list with search — backend `GET /v1/inventory` and `/v1/inventory/search`; no app screen
- [ ] 🟡 Scan screen + editable review list for multiple items — scan/OCR screens only; no review list
- [ ] ⬜ Sold and edit buttons
- [x] ✅ Inventory table: supplier, part type, brand, part number, size, quantity, condition, updated date — `backend/src/db/schema/domain.ts`
- [ ] ⬜ AI extraction function for scans (parse OCR lines into stock fields)
- [ ] 🟡 Match score from stock match, distance and past reply speed — score uses stock, distance, freshness, trust; reply speed is computed but not scored
- [ ] 🟡 Timer or manual "widen search" — manual endpoint exists; no timer/auto-widen
- [ ] ⬜ Done-when test: scanned register adds items; matching request reaches that supplier first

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
- ✅ KYB: GSTIN checksum validation, PAN derivation, documents, verification workflow, public business profiles
- ✅ Inventory API: create/list/edit, freshness confirm, CSV import (sync + async jobs), nearby stock search
- ✅ Orders: handover code, GST invoice attachment, offline payment status, reviews, disputes, 48 h auto-complete
- ✅ Messaging API: threads and messages with contact-info masking until an order exists
- ✅ Notifications backend: in-app rows, Expo push, email, unread count, push-token pruning
- ✅ Admin API: verifications, disputes, reports, categories, part/brand verification, metrics, audit log
- ✅ Media via ImageKit: signed uploads, public/private purposes, access checks
- ✅ On-device barcode/QR scan → prefilled search — `app/src/app/scan.tsx`
- ✅ On-device OCR with PP-OCRv6 — `app/src/app/ocr.tsx`
- ✅ Design system, light/dark theme, MMKV storage, React Query, seed demo accounts/data, backend tests

> Note: several of these are API-only (admin, messaging, inventory, notifications). They work but have no screen yet.

---

## What to build next (demo blockers, in order)

1. **Supplier inbox + request detail + reply form** — without this, the V1 two-phone demo cannot be done from the app.
2. **Register the Expo push token after sign-in + notification list** — alerts are sent but never reach the phone.
3. **Attach photo and voice note to a request** — media upload and recorder already exist; wire them into the request form.
4. **V2 Snap and Speak** — server AI function, "Analysing" state, editable summary card, follow-up prompt, manual fallback.
5. **V3 inventory screens** — list/search, add/edit, Sold button, scan → review list → save.
6. **Five-best-first alerting + timed widen** — finish the Smart Match behaviour described in the plan.
7. **V4 bearing table + substitute comparison + technician approval** — the last demo feature.
