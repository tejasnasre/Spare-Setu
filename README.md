<p align="center">
  <img src="app/assets/images/icon.png" alt="Spare Setu logo" width="96" />
</p>

<h1 align="center">Spare Setu — सेतु</h1>

<p align="center">
  <strong>The part stopping your production line is probably already sitting a few kilometres away.</strong><br/>
  Spare Setu is the bridge between the factory whose line has stopped and the dealer, repair shop,
  or neighbouring factory that already has the part.
</p>

<p align="center">
  <a href="https://spare-setu-703291f54fc9.herokuapp.com/health">🟢 Live API health</a> ·
  <a href="docs/ProblemStatement.md">Problem statement</a> ·
  <a href="docs/Solution.md">Full solution write-up</a> ·
  <a href="FEATURE-CHECKLIST.md">Feature checklist (71/71 built)</a>
</p>

---

## TL;DR for judges

| | |
|---|---|
| **Problem** | A production line stops for one small part — a bearing, sensor, belt or valve. The same part often exists nearby, unused. Nobody can find it fast enough, so the line waits days. |
| **Our solution** | A location-aware spare-parts network for industrial areas (starting with MIDC, Nagpur). A buyer posts one urgent request — by text, photo, or a Hindi/Marathi voice note — and the *five best-matched nearby suppliers* are alerted within seconds. Quotes come back with price, ETA and condition; the buyer accepts, pays, and tracks delivery to the gate. |
| **Why it's different** | Built for *imperfect real-world data* (paper registers, Excel, "6205 2RS" written three different ways) and for *speed over listings*: we alert suppliers by category/brand/distance even if they never listed the part, widen the search in timed waves until someone replies, and verify substitutes by exact bearing dimensions — never by guessing. |
| **Status** | Working end-to-end product, not a slide deck: mobile app (English / Hindi / Marathi) + Bun/Elysia API + Postgres, with **on-device AI in the app** (PP-OCRv6 OCR, Whisper voice search, barcode/QR scanning), server-side Gemini AI snap-and-speak requests, smart-match routing, a substitute finder, live rider tracking, online/offline payments, KYB trust checks, and stock recommendations. |

---

## 📱 App screenshots

<table>
  <tr>
    <td align="center" width="25%"><img src="web/public/screenshots/app-home.webp" alt="Home screen with search, categories and order counts" width="200" /><br/><sub><b>Home</b></sub></td>
    <td align="center" width="25%"><img src="web/public/screenshots/app-search.webp" alt="Search results for 6205 bearings from nearby sellers" width="200" /><br/><sub><b>Search nearby stock</b></sub></td>
    <td align="center" width="25%"><img src="web/public/screenshots/app-request.webp" alt="Part request form with Snap and Speak AI" width="200" /><br/><sub><b>Post a request</b></sub></td>
    <td align="center" width="25%"><img src="web/public/screenshots/app-offers.webp" alt="Three supplier offers with price, distance and pickup time" width="200" /><br/><sub><b>Compare offers</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="web/public/screenshots/app-substitute.webp" alt="Bearing substitute comparison by dimensions and seal" width="200" /><br/><sub><b>Substitute finder</b></sub></td>
    <td align="center" width="25%"><img src="web/public/screenshots/app-stock.webp" alt="Stock list with scan labels, read register and CSV import" width="200" /><br/><sub><b>My stock</b></sub></td>
    <td align="center" width="25%"><img src="web/public/screenshots/app-order.webp" alt="Order ready for pickup with status timeline and GST total" width="200" /><br/><sub><b>Order & GST</b></sub></td>
    <td align="center" width="25%"><img src="web/public/screenshots/app-substitute-offer.webp" alt="Substitute offer locked until a technician approves it" width="200" /><br/><sub><b>Technician approval</b></sub></td>
  </tr>
</table>

<sub>Real captures from the Android app, using demo data. The <a href="web/">landing page</a> uses the same files.</sub>

---

## 1. The problem — "The Missing Spare Part"

> A factory production line can stop completely because of one small part, such as a bearing, sensor, belt or valve. Every hour the line is down costs money, delays orders and idles workers. Very often, the same part is sitting unused in a nearby factory's stores, with a local dealer, or in a repair shop a few kilometres away. The factory that needs it doesn't know, and the one that has it doesn't know anyone needs it.
>
> — Hackathon problem statement ([docs/ProblemStatement.md](docs/ProblemStatement.md))

**In one line:** spare parts exist in the local industrial ecosystem, but there is no fast, trusted way to find them — so lines wait days for a part that is available nearby.

**Who feels this pain**

- **Factory maintenance & procurement teams** — under pressure to restart the line *now*, often standing next to the machine with a phone in hand.
- **SME manufacturers in industrial areas** (MIDC, MIHAN, …) — they can't afford long stoppages or deep in-house inventories.
- **Dealers, distributors & repair shops** — holding stock that buyers simply cannot see.
- **Neighbouring factories** — holding idle/surplus spares in stores that never reach anyone.

**Constraints we designed around** (these shaped every decision in the product):

1. **Urgency is everything.** A part found tomorrow may already be too late. Our core metric is *minutes to first quote*, then *request → part in hand*.
2. **Data is imperfect.** Stock lives on paper registers, basic spreadsheets and Tally. The same part appears as `6205-2RS`, `6205 2RS`, `SKF bearing 25 mm`. The solution must work with partial, messy data — a listing needs only a title to be useful.
3. **Start small, grow by area.** Prove it with a handful of factories in one industrial area, then expand area-by-area — no redesign needed.

---

## 2. Our solution

**Spare Setu** (Setu = *bridge*) is a request-first network, not a static catalogue:

```
Factory line stops ──▶ Buyer posts request            ──▶ 5 best nearby suppliers alerted (seconds)
   (photo / voice /      (instant in-stock matches        "Wave 1" — ranked by stock match,
    part number)          returned immediately)             distance, freshness, trust, reply speed
                      ◀── Quotes: price · ETA · condition · warranty · delivery fee
                      ──▶ Buyer compares, accepts        ──▶ Order + GST invoice + handover code
                      ──▶ Optional online payment,        ──▶ Rider booked, live-tracked to the gate
                          substitute approved by
                          a technician if needed
                      ──▶ Handover code at pickup        ──▶ Delivered, reviewed, reputation updated
```

### The key insight

A search page is useless when the local network is still sparse — nobody has listed anything yet. So Spare Setu **broadcasts the request to suppliers who deal in that category/brand nearby, even if they haven't listed the exact part**. The right dealer's phone buzzes even on day one. And if the first wave doesn't reply, the search **auto-widens in timed waves** (line-down: every 10 min, up to 150 km) until someone does — or the buyer widens it manually with one tap.

### Rivals can trade: private mode

The factory that has the part is often your competitor, and it won't show its stock or its name. So **we ask, we don't list**. Private stock is never searchable. We match it silently, the factory can make an unnamed offer ("Verified by Spare Setu", price, time), and names are exchanged only when both sides agree. The seller always decides last, already knowing who is asking. On by default for factories ([how it works](docs/private-mode.md)).

### The other big insight: safety-critical matching is rule-based, AI only explains

For substitutes, an LLM guessing dimensions could shut down (or damage) a machine. So compatibility is decided by **deterministic rules over a hand-checked bearing table** (exact bore/OD/width + seal-compatibility rules), and AI is allowed only to *explain* a result the rules already verified. The same philosophy applies throughout: transparent, explainable scoring — never a black box.

---

## 3. How it works, step by step

1. **Buyer raises a request in under a minute** — part name/number, quantity, urgency (*Line down / Urgent / Planned*), brand, "equivalent part OK", plus an optional photo and voice note. Or they just **snap a photo of the bearing box and speak in Hindi/Marathi/English** — AI drafts the request for them to check and edit (see *Snap & Speak* below).
2. **Instant answers first.** Matching in-stock parts nearby are returned immediately with the request.
3. **Smart Match alerts Wave 1** — the five best suppliers, ranked by stock match, distance, stock freshness, trust rating and measured reply speed. Push notification (+ email for line-down; SMS fallback for suppliers without the app).
4. **Suppliers quote** price, condition, ETA, warranty, payment terms and delivery fee — or decline with a reason, or flag "*have an alternative*".
5. **Buyer compares fastest-first and accepts.** If the quote is a substitute/equivalent bearing, it is **blocked until a technician approves it** (with the approver recorded on the order).
6. **Order is created** with GST (CGST+SGST intra-state / IGST inter-state, in paise), immutable buyer/seller/part snapshots, and a 6-digit handover code (only its hash is stored).
7. **Delivery**: seller books a rider; the rider needs **no app** — a tokenised tracking page shares live location from the phone browser. Payment is online (Razorpay, env-gated) or offline (cash/UPI/credit recorded on the order).
8. **Handover & close**: buyer shows the code at the gate → delivered → completed → review & ratings update everyone's trust score.

Suppliers can also list stock the easy way — **photograph a register page, box label or bill** (on-device OCR + barcode/QR scan → editable drafts), **import a messy CSV/Excel**, or type just a title. A DataBridge desktop client syncs Excel inventory from Windows PCs.

---

## 4. Features (all built — 71/71 on our checklist)

Full audited checklist: [`FEATURE-CHECKLIST.md`](FEATURE-CHECKLIST.md). Highlights by journey:

### 🧑‍🏭 For buyers (factories)
- Request by text, photo and/or voice note, with urgency levels that change alert radius & expiry (line-down 30 km/24 h → planned 60 km/14 d)
- **Snap & Speak AI** — photo of a part/box + Hindi/Marathi/English voice → structured draft (part type, brand, part number, size, qty, urgency) with a transcript, uncertain fields flagged, and a follow-up question ("take a clearer photo"); always editable, manual form is the fallback
- Instant nearby in-stock matches; offers sorted fastest-first; one-tap accept
- **Substitute Finder** — verified alternatives with a required-vs-substitute comparison (bore × OD × width × seal), plain-language "why it matches", warnings, nearby stock, and technician approval before ordering
- Edit / widen / cancel requests; order timeline; messaging with contact masking until an order exists; disputes & reviews
- Guest-first storefront to browse/search stock, cart and direct checkout

### 🏭 For suppliers (dealers, repair shops, factories with surplus)
- Inventory by photographing labels/registers/bills (AI + on-device OCR parsing into editable rows), CSV import (loose headers, `₹` formats, per-row errors), DataBridge Excel sync
- Stock freshness ("still on my shelf?" one-tap confirm — stale stock ranks lower), sold/relist, photos
- Incoming-request inbox with unread counts; quote, decline, or "have an alternative"
- Rider booking + live tracking, GST invoice, offline/online payment status
- **Stock recommendations** — "which spares should I keep?" scored from nearby unmet demand + own sales history + stock gaps, each with reasons and one-tap add/restock

### 📱🤖 The app + AI — on-device models first, Gemini where it helps

**About the app:** the mobile app (Expo SDK 58 / React Native / Expo Router, in English, Hindi and Marathi) is the main product surface — one app serves both sides. Buyers browse/search stock, post requests, compare quotes, order and message; suppliers manage inventory, quote incoming requests, book riders and view recommendations. It is designed for the shop floor: big touch targets, camera/photo/voice-first input (no typing a part number with greasy fingers), push notifications, and graceful fallbacks when AI or the network is unavailable. Because it uses native modules (VisionCamera, ExecuTorch inference, audio, push), it needs a development build — Expo Go cannot run it.

**AI built into the app — on-device models (ExecuTorch via `react-native-executorch`):**

- **On-device OCR — PP-OCRv6 Small (Paddle)** (`app/src/app/ocr.tsx`): photograph a part number, nameplate, delivery note or register page and read the text right on the phone — with confidence scores, copy/search actions, or conversion into inventory drafts. The model downloads once (progress shown, then cached); after that, OCR runs offline and the photo is not uploaded just to be read. Photos are downscaled to a 1600 px longest edge first, so low/mid-range Android phones stay within memory.
- **On-device voice search — Whisper + FSMN-VAD** (`app/src/app/voice-search.tsx`): speak a search in English, Hindi or Marathi (following the app locale). FSMN voice-activity detection decides when you start/stop speaking, Whisper transcribes on-device (16 kHz pipeline: resampling, silence rejection and transcript cleaning in `app/src/lib/voice-search.ts`), and the transcript opens the normal text/semantic search. Your voice is transcribed on the device and never uploaded as audio.
- **On-device barcode/QR scanning — VisionCamera v5 + MLKit** (`app/src/app/scan.tsx`): scan any part-label format on-device — a decoded part code goes straight to search, a product QR deep-link opens that listing, and in inventory mode codes can be batch-scanned into editable stock drafts. Torch support included, with OCR/typing as the fallback when a label has no readable code.

**Server-side AI — Google Gemini (key stays on the backend; the app never holds it):**

- **Snap & Speak request drafting** — photo of a part/box and/or a Hindi/Marathi/English voice note → structured, editable draft (part type, brand, part number, size, qty, urgency) with transcript, uncertain fields flagged, and a follow-up question; fixed JSON schema, 503/unavailable → the manual form stays ready.
- **Register/inventory parsing** — on-device OCR lines are sent to Gemini (`POST /v1/ai/inventory-parse`) to extract stock rows (title, part number, brand, quantity, price in paise); if that call fails, the app's local heuristic parser (`linesToDrafts` in `app/src/lib/inventory-parse.ts`) produces the drafts instead.
- **Semantic & photo search embeddings** — Gemini Embedding 2 (768-dim) embeds listing text *and* photos into one vector space stored in Postgres (`pgvector`), so text can match photos and a photo of a broken part can find similar listings (`/photo-search`). Without keys, keyword/`pg_trgm` search still works and photo search degrades to text search.
- **Substitute explanations only** — Gemini explains, in plain language, a compatibility result that deterministic bearing rules already verified (`POST /v1/substitutes/explain`). It cannot invent dimensions, give a safety verdict, or bypass technician approval.

> **How we split the AI:** on-device where the job is private, repetitive and must work offline (reading text, listening, scanning labels); Gemini where the input is messy language/multimodal data (a spoken request, a handwritten register, a photo with no label); and plain rules where safety matters (bearing dimensions). Every AI path has a non-AI fallback.

### 🛡️ Trust, built like Indian B2B needs it
- **KYB for every business**: GSTIN checksum + uniqueness, PAN derived from GSTIN, Udyam validation, human verification queue with documents
- Only verified sellers can quote; buyers can still post requests before full verification so a stopped line is never blocked by paperwork
- Role-based access inside a business: owner/admin, procurement (can spend), maintenance (can request/receive, *cannot* spend, *can* approve substitutes), store keeper, sales, viewer — enforced server-side on every call
- **Private mode**: factories trade without showing their name or stock until both sides agree ([docs](docs/private-mode.md))
- Privacy by design: supplier view hides budget & exact location; contacts hidden until an order exists; chat blocks phone/email before an order; signed expiring URLs for private documents; audit log; append-only order events
- Verified businesses & ratings, disputes, reports, admin moderation

### 🚚 Delivery & payments
- **Live delivery tracking without an app** — tokenised rider page, location ~every 10 s while open, distance-to-drop, timeline, Maps links ([docs](docs/delivery-tracking.md))
- **Online payments (Razorpay)** — hosted checkout, HMAC-verified callback *and* webhooks, idempotent marking-paid; cleanly disabled (offline flow) when keys aren't configured ([docs](docs/payments.md))
- SMS fallback alerts (Brevo) for suppliers without push; Expo push + email otherwise ([docs](docs/notifications.md))

### 🌐 Made for the shop floor
- **Full UI in English, Hindi and Marathi**, Intl-formatted money/dates, Devanagari fonts
- Works with greasy fingers and bad networks in mind: big touch targets, photo/voice-first input, graceful AI/network fallbacks everywhere

---

## 5. A 5-minute demo script for judges

1. **Phone A (factory):** open *Request* → tap **Snap & Speak** → snap a bearing box (or attach a photo) → record *"Mujhe SKF 6205 bearing do piece chahiye, line band hai"* → AI draft appears with transcript and any uncertain field flagged → Send.
2. **Same screen:** instant in-stock matches nearby appear; note the alert routing — *Wave 1, 5 suppliers* (request shows widen controls).
3. **Phone B (dealer):** push notification → incoming inbox → open request → send a quote. For the substitute twist, quote an equivalent (e.g. `6205-ZZ` when `6205-2RS` was asked) and mark it as an alternative.
4. **Phone A:** quote arrives → see the **Substitute Finder comparison card** (25×52×15 mm, seal caveat) and the "technician approval required" block → approve as maintenance → accept.
5. **Either phone:** order detail — GST breakup, handover code, **Book rider** → open the rider tracking link in a browser → move → live distance updates. Mark delivered with the code.
6. **"But that factory is my competitor!"** Search `D1VW001CNJW`: nothing is listed. Post it as a request: a private factory answers with its **name hidden**. Accept, and the factory sees who you are and picks *Confirm and share my name* or *Decline, stay hidden*.
7. **Supplier phone:** *My stock* → photograph a register page (read on-device by PP-OCRv6, then turned into editable rows) / scan label barcodes / import CSV → item live; open *Recommendations* to see demand-based stock suggestions. Bonus: use **voice search** (on-device Whisper) to find a part by speaking in Hindi/Marathi.

---

## 6. Impact & scale plan

- **Pilot:** one industrial area (MIDC Hingna, Nagpur — seeded). Onboard 10–15 factories + 5–8 dealers in person, import their spreadsheets for them, verify KYB same-day. Success metric: *minutes to first quote* and fill rate per area (already exposed in admin metrics).
- **Density before geography:** every factory can list idle spares, so each buyer is also a potential seller — the network gets useful before it gets big.
- **Expand by flipping a flag:** areas (Butibori, MIHAN, Kalmeshwar…) are data rows (`is_live`), and matching is radius-based — new areas need **no code changes**, and neighbouring areas connect automatically for rare parts.
- **Network effects:** unfulfilled requests become demand signals ("23 requests for Fanuc spindle parts nearby") that recruit dealers and drive the stock-recommendations engine.
- **What we measure:** minutes-to-first-quote, request→in-hand time, fill rate, wave depth needed, repeat usage — speed and trust, not vanity listings.

---

## 7. Architecture

```mermaid
flowchart LR
    subgraph Client["Mobile app (Expo / RN)"]
        A["Buyer app"] 
        B["Supplier app"]
        C["Camera · on-device OCR/Whisper/barcode · Push"]
    end
    subgraph API["Backend — Bun + Elysia :3000"]
        D["Auth + RBAC<br/>Better Auth · KYB"]
        E["Requests · Quotes · Orders"]
        F["Smart Match routing<br/>waves + scoring"]
        G["Inventory · Catalog<br/>fuzzy + semantic search"]
        H["AI layer (Gemini)<br/>drafts · parsing · explain"]
        I["Delivery · Payments<br/>Razorpay · rider tracking"]
    end
    J[("Postgres (Supabase)<br/>pg_trgm · pgvector")]
    K[("Redis<br/>rate limits")]
    L["ImageKit<br/>signed uploads"]
    M["Brevo · Expo Push<br/>email · SMS · push"]
    N["Gemini API<br/>key server-side only"]
    O["DataBridge<br/>Windows Excel sync"]

    A & B & C --> D
    D --> E --> F
    E --> G
    F --> H
    E --> I
    G --> J
    E --> J
    F --> J
    K -.-> API
    L -.-> API
    M -.-> API
    H -.-> N
    O --> G
```

**Stack**

| Layer | Choice | Why |
|---|---|---|
| Mobile | Expo SDK 58 · React Native · Expo Router · React Query · MMKV · Reanimated · VisionCamera | One codebase, phone-first (shop floor); native camera/OCR/voice runs on-device via ExecuTorch + MLKit barcode scanning, so the app needs a dev build |
| Backend | Bun · Elysia (typed, schema-validated routes) | Fast cold start, end-to-end type safety |
| Data | Supabase Postgres via `Bun.sql` + Drizzle, `pg_trgm` + `pgvector` | Real transactions (`FOR UPDATE`) for stock/orders; trigram fuzzy part-number matching; embeddings for semantic search |
| Auth | Better Auth (email/mobile OTP, organizations, admin) | Business RBAC + platform staff roles, enforced server-side |
| Media | ImageKit signed direct uploads, private docs via expiring URLs | Photos/voice/KYB docs without exposing storage keys |
| AI | On-device: ExecuTorch (PP-OCRv6 OCR, Whisper + FSMN-VAD voice) · MLKit barcode · Server: Google Gemini | On-device models read/scan/listen offline and privately (downloaded once, then cached); Gemini handles multimodal drafting, inventory parsing, embeddings and explanations — the app never holds the Gemini key, and every AI path has a non-AI fallback |
| Payments/Delivery | Razorpay (env-gated) · tokenised browser tracking pages | UPI/cards/banking when configured; riders need no app install |
| Infra | Heroku (container), GitHub Actions CI → deploy on green `main` | Live: <https://spare-setu-703291f54fc9.herokuapp.com/health> |

**Design principles worth noting for judges**

- **Deterministic where safety matters, AI where language is messy.** Bearing compatibility = exact-dimension rules over a hand-checked ISO 15 / SKF-FAG table; AI only explains.
- **Transparent scoring.** Match score = `0.50·text + 0.20·distance + 0.10·freshness + 0.10·trust + 0.10·reply-speed`; recommendations and substitute verdicts always show their reasons.
- **Graceful degradation everywhere.** AI down → manual form. Payments unconfigured → offline status flow. Redis down → in-memory rate limits. No push token → SMS.
- **Money & law handled correctly:** integer paise, CGST/SGST vs IGST, immutable party/part snapshots on orders (records archived, never deleted), versioned legal consent, audit log.
- **Performance on low-end Android:** bounding-box geo prefilter before haversine, GIN trigram/full-text indexes, keyset pagination, denormalised counters, fire-and-forget notifications, 1-minute lock-guarded sweeper jobs (expiry, auto-widen, auto-complete).

Key endpoints: `POST /v1/requests` · `GET /v1/requests/incoming` · `POST /v1/requests/:id/quotes` · `POST /v1/quotes/:id/accept` · `GET /v1/requests/:id/substitutes` · `POST /v1/ai/request-draft` · `POST /v1/ai/inventory-parse` · `GET /v1/inventory/recommendations` · `POST /v1/orders/:id/delivery` · `POST /v1/orders/:id/payments` — full detail in [`docs/`](docs/).

---

## 8. Repository layout

| Folder | What it is |
|---|---|
| [`app/`](app/) | Expo / React Native mobile app (Expo Router). Screens in `app/src/app/`, shared code in `app/src/lib/`, components in `app/src/components/` |
| [`backend/`](backend/) | Bun + Elysia API. Routes in `backend/src/modules/`, business logic in `backend/src/lib/`, schema in `backend/src/db/schema/` |
| [`web/`](web/) | Next.js landing page with app and DataBridge screenshots and download links. Uses the app's Amber Minimal colors and Geist font |
| [`desktop/`](desktop/) | DataBridge, the Windows desktop client that syncs Excel inventory into the backend |
| [`docs/`](docs/) | Problem statement, solution, and per-feature deep dives (AI/Smart Match, Substitute Finder, delivery, payments, recommendations, deploy…) |
| `FEATURE-CHECKLIST.md` | Audited feature checklist — 71/71 done |

---

## 9. Run it locally

Package manager is **Bun** everywhere. Run commands from inside `app/`, `backend/` or `web/`, not the root.

### Backend (Docker-backed Postgres + Redis + Mailpit)

```bash
cd backend
cp .env.example .env        # fill DATABASE_URL (local line is commented in the file), BETTER_AUTH_SECRET…
bun install
bun run local:setup         # docker Postgres :55432 · Redis :56379 · Mailpit UI http://localhost:8025
bun run dev                 # API on :3000
bun run test:e2e            # unit + full marketplace e2e tests
```

Mail goes to Mailpit locally (never real inboxes). Without `GEMINI_API_KEY` / ImageKit / Razorpay keys the API still runs — AI, uploads and online payments degrade cleanly (see `backend/.env.example`).

### App

```bash
cd app
cp .env.example .env        # EXPO_PUBLIC_API_URL=http://<your-lan-ip>:3000 (device) or localhost (simulator)
bun install
bunx expo start             # or: bunx expo run:android for a dev build
```

> The app uses native modules (VisionCamera, on-device OCR/Whisper, push) that **Expo Go doesn't include** — use a development build (`bunx expo run:android` / `eas build --profile development`). EAS profiles (development / preview / production) are in `app/eas.json`.

### Website

```bash
cd web
bun install
bun run dev                 # landing page on :3000 (Next.js picks another port if the API is using it)
```

Quality gates (also enforced in CI):

```bash
# backend/
bun run typecheck && bun run test:e2e
# app/
bun run typecheck && bun run lint
```

---

## 10. Honest scope & what's next

**Built & working:** the full V1 request→quote→order→delivery flow on two phones, Snap & Speak AI, Smart Match waves, substitute finder with technician approval, rider live-tracking, env-gated Razorpay payments, KYB/ratings/disputes, stock recommendations, SMS fallback, storefront + cart, DataBridge Excel sync, EN/HI/MR localisation. (71/71 checklist items; the admin/API surface works but has no admin UI screen yet.)

**Next (roadmap):** realtime quote/order updates over WebSocket, saved "part alerts", WhatsApp notifications, live GSTIN lookup via GSP + penny-drop verification, brand-partner counterfeit reporting, PostGIS/queue-backed jobs at scale. See [`docs/Solution.md` §8](docs/Solution.md) for the full roadmap.

---

## 11. Documentation map

- [Problem statement](docs/ProblemStatement.md) · [Solution](docs/Solution.md) · [Feature checklist](FEATURE-CHECKLIST.md)
- [Private mode](docs/private-mode.md) · [AI endpoints & Smart Match](docs/ai-and-smart-match.md) · [Substitute Finder](docs/substitute-finder.md)
- [Delivery tracking](docs/delivery-tracking.md) · [Payments](docs/payments.md) · [Notifications](docs/notifications.md)
- [Stock recommendations](docs/stock-recommendations.md) · [DataBridge API](docs/databridge-api.md) · [Deploy](docs/deploy.md) · [Design system](docs/design-system.md)

---

<p align="center"><i>Spare Setu — because the part your line is waiting for is probably already nearby.</i></p>
