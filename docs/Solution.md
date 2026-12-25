# Spare Setu — Solution

> **Setu (सेतु) = bridge.** We bridge the factory whose line has stopped and the dealer, repair shop or neighbouring factory that has the part a few kilometres away.

Problem: [ProblemStatement.md](./ProblemStatement.md) · API reference: [api.md](./api.md) · Auth/RBAC: [auth.md](./auth.md)

---

## 1. Who we are building for

| Person | Situation | What they need from us |
|---|---|---|
| **Maintenance engineer** at an SME factory (MIDC Hingna, Butibori, MIHAN) | A bearing seized and the line is down. Standing next to the machine, phone in hand, greasy fingers, poor network. | Raise a request in under 60 seconds (photo, part number, or just "conveyor bearing"). See *who nearby has it right now*. |
| **Purchase / procurement officer** | Must approve the spend, needs a GST invoice, a PO number and a supplier they can trust. | Compare offers by **time-to-hand**, price and trust. A legally clean order record. |
| **Owner** of a small factory | Can't afford downtime. Also has idle spares sitting in the store. | A way to sell surplus spares to neighbours. |
| **Dealer / distributor sales person** | Has stock nobody can see. Data lives in Tally, Excel or a paper register. | Get urgent requests pushed to them. List stock with almost no effort. |
| **Repair shop** | Has refurbished or used parts and repair skills. | Get leads for "refurbished OK" requests. |
| **Spare Setu staff** (verifier, admin) | Must keep the network trustworthy. | KYB review queue, dispute resolution, moderation, metrics. |

## 2. Constraints that shaped every decision

1. **Speed is the product.** A part found tomorrow may already be too late. The core metric is **minutes to first quote**, followed by **hours from request to part in hand** (both are exposed in `/v1/admin/metrics`).
2. **Data is imperfect.** Stock lives on paper, Excel or Tally. The same part is written "6205-2RS", "6205 2RS" or "SKF bearing 25 mm". So:
   - a listing needs **only a title**. Part number, brand, price and catalog link are all optional.
   - part numbers are **normalised** (`6205-2RS/C3 → 62052RSC3`) and matched with **trigram fuzzy search plus full-text search**.
   - a curated **catalog with cross-references** (SKF 6205-2RSH ≡ FAG 6205-2RSR ≡ NSK 6205DDU ≡ NTN 6205LLU) lets a FAG request find SKF stock.
   - **CSV import** accepts loose headers ("Part No", "Qty", "Make", "Rate", "UOM"), Indian number formats ("₹ 310.50") and word values ("Nos", "surplus"). Errors are reported per row.
   - stock carries a **freshness** timestamp. One tap confirms "still on my shelf", and stale stock ranks lower.
3. **Sparse network at launch.** With only a handful of businesses, stock lists will be incomplete. So a request is **broadcast to suppliers who deal in that category or brand nearby, even if they haven't listed the part**. That is the difference between an empty search page and a phone that buzzes at the right dealer.
4. **Trust and legality (Indian B2B).**
   - Every business does **KYB**. GSTIN is format- and **checksum-validated** and must be unique. PAN is derived from the GSTIN. Udyam is format-validated. A human verifier reviews documents (GST certificate, Udyam, or PAN plus a shop/factory licence).
   - **Only verified sellers** can quote or receive orders. Buyers must be verified or pending to place orders. Unverified buyers can still post up to 3 requests, so a stopped line is never blocked by paperwork.
   - Every order stores **immutable snapshots** of both parties (legal name, GSTIN, address, state code) and of the part. This is the legal record even if profiles change later.
   - **GST is computed correctly**: intra-state CGST+SGST and inter-state IGST, in integer **paise**. Delivery is included in the taxable value.
   - An **append-only order event log**, an **audit log** for sensitive actions, and **consent records** (Terms, Privacy, Seller Agreement, versioned, with IP and user agent) support the IT Act and DPDP Act 2023.
   - Contacts (phone, email) are hidden until an order exists. Chat **blocks phone numbers and emails** before an order, to discourage off-platform deals. The buyer's budget ceiling and exact coordinates are never shown to suppliers.
   - **Private mode** (default for factories): a rival's stock is never listed, only matched silently, and names stay hidden until both sides agree. See [private-mode.md](./private-mode.md).
   - The **handover code** proves delivery: a 6-digit code the buyer shows at pickup or delivery. Only its SHA-256 hash is stored, with a maximum of 5 attempts.
   - Records with order history are **archived, never deleted**. GST law requires keeping books for about 6 years. User deletion detaches personal data but keeps the transactional records.
5. **Start small, grow by area.** `industrial_area` has an `is_live` flag. We launch in **MIDC Hingna** (seeded), then open Butibori, MIHAN and Kalmeshwar. All matching is radius-based, so new areas need no code changes.

## 3. How it works (MVP flow)

```
Factory (buyer)                     Spare Setu                          Dealers / repair shops / factories (sellers)
───────────────                     ──────────                          ───────────────────────────────────────────
POST /v1/requests  ───────────────▶ 1. instant stock match (≤ radius)
 "6205-2RSR ×2, LINE DOWN"          2. route to: stock matches + category/brand dealers nearby ──▶ push + (line-down) email
 ◀── inStockNearby[] (instant)                                                                     GET /v1/requests/incoming
                                                                                                   POST /v1/requests/:id/quotes
 ◀── push "New offer: ₹450, 45 min" ◀────────────────────────────────────────────────────────────  (price, condition, ETA, GST)
POST /v1/quotes/:id/accept ───────▶ transaction: lock quote, reserve stock, GST totals,
 ◀── order + 6-digit handover code   party snapshots, close request if fully covered ────────────▶ "Order placed — confirm"
                                                                                                   confirmed → out_for_delivery
 shows code at the gate ───────────────────────────────────────────────────────────────────────▶  delivered (enters code)
POST status=completed (or auto after 48 h) ─▶ reputation++, review, stock decremented
```

Alternative path: the buyer searches stock (`GET /v1/inventory/search`) and buys a priced listing directly (`POST /v1/orders`).

### Matching score (transparent, rule-based for the MVP)

```
score = 0.55·text + 0.25·distance + 0.10·freshness + 0.10·trust
text      = max(exact catalog part, exact normalised PN, catalog cross-reference 0.95,
                trigram similarity of PN, full-text rank, title similarity)
distance  = 1 − d / radius
freshness = 1 within 7 days of last stock confirmation, falling to 0 at 90 days
trust     = rating/5 (0.8 weight) + completed-order bonus
```

Default radius and expiry depend on urgency: line-down 30 km / 24 h, urgent 25 km / 72 h, planned 60 km / 14 days. The buyer can **widen** the radius, which re-broadcasts the request to newly reachable suppliers.

## 4. Roles and permissions

There are two layers, both enforced server-side on every request.

**Business roles** (Better Auth organization plugin, custom access control):

| Role | Typical person | Can |
|---|---|---|
| `owner` / `admin` | Proprietor, director | Everything, including team, KYB and profile |
| `procurement` | Purchase officer | Raise requests, **accept/reject quotes, place orders**, receive, dispute, review |
| `maintenance` | Shop-floor engineer | Raise and edit requests, view, receive goods. **Cannot spend money.** |
| `store_keeper` | Stores in-charge | Manage and **import** inventory, fulfil and receive orders |
| `sales` | Dealer counter / sales | Manage inventory, **quote**, fulfil and cancel orders, chat |
| `viewer` | Accountant, auditor | Read-only |

**Platform roles** (Better Auth admin plugin): `user`, `verifier` (KYB review, catalog), `admin` (everything, plus moderation, disputes and audit).

The acting business comes from the `X-Organization-Id` header, or else the session's active organization. Membership and role are re-checked on every call (see `backend/src/plugins/context.ts`).

## 5. Architecture

- **Runtime:** Bun + Elysia (typed routes, schema validation on every input).
- **DB:** Supabase Postgres through Bun's built-in client (`Bun.sql`, Drizzle `bun-sql` driver), which gives real transactions with `SELECT … FOR UPDATE` for stock and order safety. Drizzle ORM with snake_case columns. Extensions: `pg_trgm`, `vector`. Production connects through Supabase's **session pooler (port 5432)**; the transaction pooler (6543) is rejected at startup because the jobs sweeper holds a session-level advisory lock. The backend talks to Postgres directly and never uses Supabase's Data API (PostgREST), so that API should stay disabled.
- **Auth:** Better Auth with three app methods for sign-in and account creation: **email + password**, **email OTP**, and **Indian mobile OTP** (6-digit code, 10 min expiry). New email+password accounts verify with a code (no web link); new emails/numbers on the OTP methods create the account on verify. Forgotten passwords reset with an emailed code, then sign in automatically. Verified email or mobile required; the emailOTP, phoneNumber, organization (businesses), admin (staff) and Expo plugins. Phone-verified accounts use an internal placeholder email (`@phone.sparesetu.in`). See [auth.md](./auth.md).
- **Email & SMS:** Brevo transactional API (sign-in OTP, verification, password reset, invites, line-down alerts, order and KYB updates); Brevo transactional SMS for the mobile OTP (logged in dev); Mailpit locally for email.
- **Storage:** ImageKit with direct uploads from the app using short-lived signed params. The server then verifies folder, MIME type and size before recording the file. KYB documents, invoices and dispute evidence are **private** and served through signed URLs that expire in 10–15 minutes, only to authorised viewers.
- **Push:** Expo Push API. Dead tokens are pruned automatically. Line-down requests use a high-priority channel.
- **Jobs:** an in-process sweeper every minute (expire requests and quotes, auto-complete delivered orders after 48 h, recompute supplier response time). It is guarded by a Postgres advisory lock, so it is safe with many instances.

### Security and performance

| Concern | Measure |
|---|---|
| Brute force / abuse | Better Auth DB-backed limits (sign-in 5/min, sign-up 5/10 min, reset 3/10 min). Global 300 req/min per IP. Per-route, per-user limits on writes (requests 20/h, quotes 60/10 min, imports 10/h…). Redis-backed when `REDIS_URL` is set (atomic Lua INCR+EXPIRE, one round trip, shared across instances). If Redis is down it falls back to in-memory limits instead of failing requests, and `/health` reports `rateLimitStore`. |
| Client IP spoofing | The API derives the IP from the socket, or from `X-Forwarded-For` only when `TRUST_PROXY=true`. It then injects its own header for Better Auth and overwrites any client-supplied one. |
| Sessions | Secure httpOnly cookies (bearer through the Expo plugin), 30-day sessions, 15-min "fresh" age for sensitive actions, 5-min signed cookie cache. |
| Input | Every body, query and param is schema-validated, with ID patterns and length caps. 6 MB body cap. Enum schemas carry no silent defaults (see `oneOf` in `_shared.ts`). |
| Data integrity | DB `CHECK` constraints (quantities, money ≥ 0, pincode, rating range, buyer ≠ seller, reserved ≤ quantity). Unique GSTIN and Udyam. A partial unique index allows one live quote per supplier per request. Raw Postgres errors are mapped to clean 409/422 responses. |
| Headers | `nosniff`, `X-Frame-Options: DENY`, `no-referrer`, HSTS in production, restrictive CORS (native apps need none). |
| Speed | GIN trigram and full-text indexes. Lat/lng bounding-box prefilter before exact haversine. Keyset pagination on time-ordered UUIDv7 ids. Denormalised counters (quotes, recipients, rating). Notifications are fire-and-forget. |
| Observability | One JSON log line per request (request id, status, latency). `/health` checks the DB. Audit log. |

## 6. Data model (main tables)

`organization` / `member` / `invitation` (Better Auth) → **`business_profile`** (1:1, KYB + geo + reputation) · `business_category` · `business_brand` · `verification_document` · `industrial_area`
Catalog: `part_category` (tree, HSN hints) · `brand` · `part` · `part_alias` (cross-references)
Supply: `inventory_item` (+ `inventory_media`, `import_job`)
Demand: `part_request` (+ `request_media`) · `request_recipient` (routing + supplier inbox)
Deal: `quote` → `order` (+ `order_event`, `review`, `dispute`)
Comms: `thread` · `message` · `thread_read` · `notification` · `push_token`
Trust: `legal_acceptance` · `report` · `audit_log` · `media_asset` · `rate_limit`

## 7. Growth plan (start → scale)

1. **Pilot (MIDC Hingna):** onboard 10–15 factories and 5–8 dealers in person. Import their spreadsheets for them. Staff verify KYB the same day.
2. **Density:** factories list their *idle* spares, which makes every buyer a potential seller. Track fill rate and minutes to first quote per area.
3. **Next areas:** flip `is_live` for Butibori and MIHAN. Radius matching naturally connects neighbouring areas for rare parts.
4. **Network effects:** every request with no supply is a demand signal we can show dealers ("23 requests for Fanuc spindle parts nearby"). Stock recommendations turn nearby requests, sales history and stock gaps into a ranked "what to keep on the shelf" list with plain-language reasons (`docs/stock-recommendations.md`).

## 8. Roadmap: MVP → advanced

| Phase | Feature |
|---|---|
| **Next** | Realtime via WebSocket/SSE (quote arrives, order status). Saved "part alerts" (notify me when listed). WhatsApp notifications (Business API). Hindi/Marathi copy. Rider marketplace integrations on top of the in-app rider booking + live tracking (`docs/delivery-tracking.md`). |
| **AI/ML** | **Photo → part identification** (vision model reads nameplates and bearing markings). **Voice request** in Hindi/Marathi turned into a structured request. LLM cleanup of messy CSV and Tally exports. Learned ranking (who actually wins and fulfils). Equivalent-part suggestions from spec similarity (`part.specs`). Supplier response-likelihood prediction to route line-down requests to people who answer. |
| **Trust** | Live GSTIN lookup through a GSP API (registration status, legal name match). Penny-drop bank verification. Env-gated Razorpay online payments with hosted checkout, HMAC-verified callbacks and webhooks (`docs/payments.md`). Counterfeit reporting with brand partners. |
| **Scale** | PostGIS for geo. Read replicas. Moving jobs to a queue (e.g. BullMQ on Redis). Per-area sharding of the matching cache. |

## 9. Running it

All commands run from `backend/`. **Env files:** `.env` = local dev only (docker services), `.env.prod` = production. Both are gitignored. Plain commands use `.env`; `start` and `prod:*` load only `.env.prod` (`bun --env-file`), so prod never picks up local values.

**Local (Docker: Postgres, Redis, Mailpit)**

```bash
bun install
bun run local:setup     # docker:up + db:migrate + db:seed
bun run dev             # API on :3000
bun run test:e2e        # unit + full marketplace e2e tests
```

| Script | What it does |
|---|---|
| `docker:up` / `docker:down` | Start/stop Postgres 17 + pgvector (`:55432`), Redis 7 (`:56379`), Mailpit (`:8025` UI). Data persists in volumes. |
| `docker:reset` | Wipe local DB/Redis and start fresh |
| `docker:logs` / `redis:cli` | Container logs / `redis-cli` |
| `db:migrate` / `db:seed` / `make-admin <email>` | Against the local DB |

Local emails (verification, reset, invites, order alerts) are delivered to **Mailpit at http://localhost:8025**, never to real inboxes. ImageKit has no local emulator, so uploads return 503 until you put keys of a separate dev ImageKit account in `.env`.

**Production (`.env.prod`)**

```bash
bun run prod:check      # validates .env.prod (https BETTER_AUTH_URL, secret length, Brevo/ImageKit keys) — no DB access
bun run prod:migrate    # all drizzle/ migrations on Supabase (pg_trgm, vector, schema)
bun run prod:seed       # reference data only: Nagpur areas, categories, brands, starter catalog (idempotent, never demo users)
SEED_DEMO_PASSWORD='…' bun run prod:seed:demo  # reference data + demo accounts, businesses, inventory, photos (same set as dev)
bun run prod:embed      # backfill embeddings so seeded listings show up in semantic/photo search
bun run start           # NODE_ENV=production, loads only .env.prod
bun run prod:make-admin you@company.com admin
```
