# Spare Setu Backend API Reference

Complete reference for the Spare Setu HTTP API (Bun + TypeScript + Elysia + Drizzle/PostgreSQL).

- **Base URL:** the deployment origin (e.g. `https://api.sparesetu.in`; locally `http://localhost:3000`). Better Auth uses `BETTER_AUTH_URL` as its origin.
- **Route prefixes:** JSON endpoints live under `/v1` unless noted (`/health`, `/api/auth/*`, `/track/:token`, `/pay/:token`).
- **Content type:** `application/json` except multipart photo search, Better Auth handlers, the raw-text Razorpay webhook, and the two public HTML pages (`/track/:token`, `/pay/:token`).
- **Money:** all monetary values are integer **paise** (`*Paise` fields). GST rates are percentages (`0, 0.25, 3, 5, 12, 18, 28`).
- **IDs:** opaque time-ordered UUIDv7 strings (`^[A-Za-z0-9_-]{8,64}$`). Human-readable codes: requests `REQ-XXXXXX`, orders `ORD-XXXXXXX`.
- **Timestamps:** ISO-8601 UTC strings.

---

## 1. Conventions

### 1.1 Authentication & session

- Authentication is provided by **Better Auth** mounted at `/api/auth/*` (all HTTP methods; raw request forwarded). The client IP (socket IP, or first `x-forwarded-for` entry when `TRUST_PROXY=true`) is passed to Better Auth as `x-sparesetu-client-ip` (client-sent values are overwritten).
- Sessions use Better Auth's **session cookie**; the Expo client uses the `@better-auth/expo` plugin. Trusted origins: `sparesetu://`, `TRUSTED_ORIGINS`, plus `exp://`, `exp://**`, `http://localhost:8081` outside production. Better Auth also accepts token-based auth via its own mechanisms; the regular REST guards call `auth.api.getSession({ headers })`.
- Session lifetime: 30 days, refreshed when older than 1 day; 5-minute cookie cache; `freshAge` 15 minutes for sensitive operations.
- `GET /api/auth/get-session` returns the current user+session (or `null`). `POST /api/auth/sign-out` signs out.
- **`auth` guard:** requires a valid session **and** a verified identity (`emailVerified === true` OR `phoneNumberVerified === true`).
  - `401 UNAUTHORIZED` — no/invalid session (`"Sign in required"`)
  - `403 EMAIL_NOT_VERIFIED` — session exists but identity is unverified (`"Verify your email or mobile number to continue"`)
- **`business` guard:** runs the `auth` guard, then resolves the acting organization:
  1. `x-organization-id` request header, else
  2. `session.activeOrganizationId`.
  - Missing both → `400 NO_ACTIVE_BUSINESS` (`"Select a business first"`)
  - Not a member of that organization → `403 FORBIDDEN` (`"You are not a member of this business"`)
  - Role lacks permission → `403 FORBIDDEN` (`"Your role (<role>) can't do this"`)
  - Business profile missing (unless `allowMissingProfile`) → `412 PROFILE_INCOMPLETE` (`"Complete your business profile first"`)
  - Business suspended → `403 BUSINESS_SUSPENDED` (`"This business is suspended"`)
  - `verified: true` and not verified → `403 BUSINESS_NOT_VERIFIED` (`"Your business must be verified to do this"`)
- **`platform` guard:** runs the `auth` guard and checks the user's platform role field (comma-separated role list supported). Failure → `403 FORBIDDEN` (default message).
- Header `x-organization-id` selects the acting business; clients with multiple memberships use it to switch businesses without changing the session's active organization.

### 1.2 Business roles & permissions

Business roles are enforced with Better Auth's organization access control (`roleAllows` splits the role field on commas and accepts if any listed role grants the check). Statements:

| Statement | Actions |
| --- | --- |
| `business` | `update`, `submit_verification` |
| `inventory` | `read`, `create`, `update`, `delete`, `import` |
| `request` | `read`, `create`, `update`, `cancel` |
| `quote` | `read`, `create`, `withdraw` |
| `purchase` | `accept_quote`, `reject_quote`, `place_order`, `pay_order`, `approve_substitute` |
| `order` | `read`, `fulfil`, `receive`, `cancel`, `dispute` |
| `review` | `create` |
| `message` | `read`, `send` |

| Role | Granted business statements |
| --- | --- |
| `owner` | All of the above + Better Auth organization owner statements |
| `admin` | All of the above + Better Auth organization admin statements |
| `procurement` | Organization member statements + `inventory: read`; `request: read, create, update, cancel`; `quote: read`; `purchase: accept_quote, reject_quote, place_order, pay_order`; `order: read, receive, cancel, dispute`; `review: create`; `message: read, send` |
| `maintenance` | Organization member statements + `inventory: read`; `request: read, create, update`; `quote: read`; `purchase: approve_substitute`; `order: read, receive`; `message: read, send` |
| `store_keeper` | Organization member statements + `inventory: read, create, update, delete, import`; `request: read`; `quote: read`; `order: read, fulfil, receive`; `message: read` |
| `sales` | Organization member statements + `inventory: read, create, update`; `request: read`; `quote: read, create, withdraw`; `order: read, fulfil, cancel`; `message: read, send` |
| `viewer` | Organization member statements + `inventory: read`; `request: read`; `quote: read`; `order: read`; `message: read` |

`GET /v1/businesses/roles` exposes this role → statements map publicly.

### 1.3 Platform roles & permissions

Platform statements: `verification: read, review`, `catalog: manage`, `moderation: read, act`, `audit: read` (plus Better Auth admin-plugin defaults).

| Role | Grants |
| --- | --- |
| `user` | none |
| `verifier` | `verification: read, review`; `catalog: manage`; `moderation: read`; `user: list, get` |
| `admin` | All platform admin-plugin statements + `verification: read, review`; `catalog: manage`; `moderation: read, act`; `audit: read` |

### 1.4 Error envelope

Every error is returned in one shape:

```json
{
  "error": {
    "code": "UNPROCESSABLE",
    "message": "Human readable message",
    "details": { "field": "optional" },
    "requestId": "0196f0c1-..."
  }
}
```

`details` is omitted or `undefined` when absent. Common codes and their HTTP status:

| Status | Code | When / details |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | Malformed JSON body (`"Malformed request body"`), or route-specific bad requests (e.g. terms not accepted) |
| 400 | `NO_ACTIVE_BUSINESS` | `business` guard could not resolve an organization |
| 401 | `UNAUTHORIZED` | No/invalid session (`"Sign in required"`) |
| 403 | `FORBIDDEN` | Missing permission / membership / side-specific denial |
| 403 | `EMAIL_NOT_VERIFIED` | Identity not verified |
| 403 | `PROFILE_INCOMPLETE` | Business profile required before this action |
| 403 | `BUSINESS_SUSPENDED` / `BUSINESS_NOT_VERIFIED` | Business state blocks the action |
| 403 | `SELLER_NOT_VERIFIED` / `BUYER_NOT_VERIFIED` | Order creation checks on the counterparty / buyer |
| 404 | `NOT_FOUND` | Resource missing (`"<Resource> not found"`), or unknown route (`"Route not found"`) |
| 409 | `CONFLICT` | Unique violation (DB `23505`: message `"This record already exists"`, `details: { constraint }`) or state conflicts (route-specific message) |
| 409 | `TECHNICIAN_APPROVAL_REQUIRED` | Accepting a substitute quote that was not yet approved |
| 412 | `PROFILE_INCOMPLETE` | Business profile is missing (raised by the `business` guard) |
| 422 | `VALIDATION` | Elysia schema validation. Message `"Some fields are invalid"`; `details: [{ path, message }]` |
| 422 | `UNPROCESSABLE` | Business rule failure, or DB check (`23514`)/invalid text representation (`22P02`) → `"Value violates a data rule"` with `details: { constraint }`; FK violation (`23503`) → `"Referenced record does not exist"` |
| 423 | `HANDOVER_LOCKED` | Too many wrong handover codes (5 attempts) |
| 429 | `RATE_LIMITED` | Rate limit exceeded (`"Too many requests, slow down"`); `details: { retryAfterSec }` and `retry-after` response header |
| 500 | `INTERNAL` | Unexpected error (`"Something went wrong. Please try again."`) |
| 502 | `STORAGE_ERROR` | ImageKit file verification failed |
| 503 | `STORAGE_UNAVAILABLE` / `PAYMENT_GATEWAY_DISABLED` / `PAYMENT_WEBHOOK_DISABLED` / `AI_UNAVAILABLE` / `PHOTO_SEARCH_UNAVAILABLE` | Optional provider not configured or failing |

Note: `GET /health` returns `503` with its normal JSON body when the database ping fails.

### 1.5 HTTP behavior, headers & CORS

- **Body limit:** 6 MB (`maxRequestBodySize`); larger requests are rejected at the server.
- **CORS:** `@elysiajs/cors` with `origin` = `CORS_ORIGINS` allow-list, or `true` outside production when unset; methods `GET, POST, PUT, PATCH, DELETE, OPTIONS`; `credentials: true`; allowed headers `Content-Type, Authorization, X-Organization-Id, X-Request-Id`; `maxAge: 600`.
- **Security headers on every response:** `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`, `cross-origin-resource-policy: same-site`, `permissions-policy: geolocation=(self)` on `/track/*` else `camera=(), microphone=(), geolocation=()`; in production also `strict-transport-security: max-age=63072000; includeSubDomains`.
- **Request ID:** an incoming `x-request-id` (truncated to 64 chars) is reused, else a UUIDv7 is generated. It is included in error envelopes and logs (not echoed as a response header).
- **Rate limits:** a global per-IP limit of **300 requests / 60 s** applies to every route except `/health`; the response sets `x-ratelimit-remaining`. Per-route limits below are keyed by signed-in user id (else IP) and the route path/scope; on limit: `429 RATE_LIMITED` + `retry-after` seconds. Storage is Redis when configured/reachable, otherwise in-memory.
- **Caching:** public read endpoints set `cache-control: public, max-age=...` where noted (also server-side cache via `s-maxage`/in-memory for meta/categories).
- **Boolean query params** use Elysia's `BooleanString`: `true`/`false` (or `1`/`0`).

### 1.6 Pagination

- **Keyset pagination (default):** query params `cursor` (opaque last item id, max 64 chars) and `limit` (1–100, default **20**; exceptions noted per endpoint: thread messages default **50**, notifications default **30**, admin audit default **50**). Items are ordered newest-first by time-ordered UUIDv7 id. Response shape:
  ```json
  { "items": [ ... ], "nextCursor": "0196f0c1-..." }
  ```
  `nextCursor` is `null` when there are no more rows. Pass it as `cursor` for the next page.
- **Browse/search offset pagination:** `cursor` is a numeric offset string (`^[0-9]{1,6}$`), `limit` 1–50 (default 20; image search default 30). Response: `{ items, total, sort, nextCursor, semantic }`. `nextCursor` is `String(offset + items.length)` while more results exist, else `null`. `semantic` is the embedding provider used (`null`, `"gemini"`, etc.).
- **Page-shaped admin list `/v1/admin/verifications`:** keyset on `businessProfile.organizationId`; returns `{ items, nextCursor }`.

### 1.7 Shared enums & value types

| Concept | Values |
| --- | --- |
| Conditions | `new`, `new_old_stock`, `refurbished`, `used_working`, `for_repair` (browse endpoints' `condition` filter also allows `for_parts` for legacy compatibility) |
| Units | `piece`, `set`, `pair`, `metre`, `kg`, `litre`, `box`, `roll` |
| GST rates | `0`, `0.25`, `3`, `5`, `12`, `18`, `28` (sent as number; stored/returned in some rows as numeric string e.g. `"18.00"`) |
| Payment terms | `advance`, `cash_on_delivery`, `upi_on_delivery`, `credit_7`, `credit_15`, `credit_30` |
| Fulfilment modes | `pickup`, `seller_delivery`, `third_party_courier` |
| Business types | `manufacturer`, `dealer`, `distributor`, `repair_shop`, `oem_service_center` |
| Constitutions | `proprietorship`, `partnership`, `llp`, `private_limited`, `public_limited`, `huf`, `cooperative`, `other` |
| Request urgency | `line_down`, `urgent`, `planned` |
| Request statuses | `open`, `quoted`, `ordered`, `fulfilled`, `cancelled`, `expired` |
| Quote statuses | `submitted`, `accepted`, `rejected`, `withdrawn`, `expired` |
| Order statuses | `placed`, `confirmed`, `ready_for_pickup`, `out_for_delivery`, `delivered`, `completed`, `cancelled`, `disputed` |
| Offline payment status (order) | `unpaid`, `partially_paid`, `paid` |
| Online payment status | `created`, `paid`, `failed` |
| Delivery statuses | `booked`, `picked_up`, `in_transit`, `delivered`, `cancelled` |
| Dispute reasons | `wrong_part`, `damaged`, `not_delivered`, `counterfeit`, `quantity_mismatch`, `price_mismatch`, `other` |
| Dispute statuses | `open`, `under_review`, `resolved`, `rejected` |
| Report entity types | `business`, `inventory_item`, `request`, `message`, `quote` |
| Report reasons | `fake_business`, `counterfeit_part`, `spam`, `abusive`, `fraud`, `other` |
| Report statuses | `open`, `actioned`, `dismissed` |
| Verification statuses | `unverified`, `pending`, `verified`, `rejected`, `suspended` |
| Lat / Lng bounds | `lat` 6–38, `lng` 68–98 (India bounds) |
| ID | string 8–64 chars, `^[A-Za-z0-9_-]+$` |

**PartySnapshot** (stored on orders, returned as `counterparty`):

```json
{
  "organizationId": "...", "legalName": "...", "tradeName": "...",
  "gstin": "27ABCDE1234F1Z5", "address": "line1, line2, city, district, state, pincode",
  "stateCode": "27", "phone": "+91..."
}
```

**publicBusiness** (public seller/counterparty card):

```json
{
  "id": "orgId", "name": "org name", "slug": "...", "logo": "url|null",
  "businessType": "dealer", "tradeName": "...", "legalName": "...",
  "city": "...", "district": "...", "state": "...", "pincode": "...",
  "industrialAreaId": "id|null",
  "hasGstin": true, "gstinMasked": "27XXXXX1234XXXX", "isMsme": false,
  "verificationStatus": "verified", "verifiedAt": "...",
  "offersPickup": true, "offersDelivery": true, "deliveryRadiusKm": 25,
  "operatingHours": { "mon": ["09:00","18:00"] },
  "description": "...",
  "rating": { "avg": 4.5, "count": 12 },
  "ordersCompleted": 10, "medianResponseMinutes": 15, "memberSince": "..."
}
```

### 1.8 Private mode (hidden names and stock)

A business with `privateMode: true` (default for `manufacturer`) is anonymous until a deal is agreed. Rationale and rules: [`docs/private-mode.md`](../docs/private-mode.md). Rules live in `src/lib/privacy.ts`.

| Moment | Supplier sees of the buyer | Buyer sees of the seller |
| --- | --- | --- |
| Request posted | `hiddenBusiness` | nothing: not even that private stock matched |
| Offer sent | `hiddenBusiness` | `hiddenBusiness` + the terms of the offer |
| Buyer accepts (order `placed`) | **full identity** | still hidden (`sellerHidden: true`) |
| Seller confirms (`confirmed`) | full identity | **full identity** |
| Seller declines (`cancelled` from `placed`) | full identity | never revealed |

**hiddenBusiness** replaces `publicBusiness`. It carries no type, rating or distance on purpose:

```json
{ "id": null, "hidden": true, "name": "Seller (name hidden)", "verificationStatus": "verified" }
```

- Private stock never appears in `/v1/browse/*`, `/v1/inventory/search`, `inStockNearby`, `matches`, `substitutes` or any count, and can't be bought by id (`404`). Going public or private takes effect at once; cached browse responses can lag by up to 5 minutes.
- `buyerHidden` / `sellerHidden` / `counterpartyHidden` in responses mean "hidden from you right now" (on orders: "the seller is not named yet"). Hidden parties have `null` ids and `distanceKm: null`.
- The setting is copied to each request, offer and chat when it is created. Switching it later doesn't unmask them.
- Text a hidden side writes (request title/description/machine, offer description/brand/notes, chat, rejection and decline reasons) is refused with `422` and `{ field }` if it contains its own name, GSTIN, PAN, phone, email, website or address.

---

## 2. Health

### `GET /health`

Public, excluded from the global rate limit. Pings PostgreSQL and (if configured) Redis.

**200** (or **503** when `db` is down):

```json
{
  "ok": true,
  "db": "up",              // "up" | "down"
  "dbMs": 3,
  "redis": "up",           // "up" | "down" | "not_configured"
  "rateLimitStore": "redis" // "redis" | "memory"
}
```

Redis being down is degraded, not fatal: global rate limiting falls back to memory.

---

## 3. Authentication — Better Auth (`/api/auth/*`)

`ALL /api/auth/*` is handled directly by Better Auth (`auth.handler`). Request/response bodies and status codes are defined by Better Auth (v1) plus its plugins; all handlers return Better Auth's standard JSON, set/clear session cookies (`sparesetu.*`; `Secure` in production), and support the `@better-auth/expo` cookie flow.

**Configuration highlights**

- **User additional fields:** `phone` (optional E.164 Indian mobile), `locale` (default `"en"`). `deleteUser` enabled.
- **Email + password:** enabled; email verification required (`requireEmailVerification: true`); password 10–128 chars; reset token expires in 30 minutes, password reset revokes sessions; verification email link expires in 24 h. `emailVerification.sendOnSignUp` is `false`: the mobile app verifies a new email with an emailed 6-digit code (`POST /email-otp/send-verification-otp` with `type: "email-verification"`, then `POST /email-otp/verify-email`, which auto-signs in). The link email remains available on demand via `POST /send-verification-email`. Reset/verification emails are queued to Brevo/Mailpit.
- **Session:** 30-day expiry, refreshed after 1 day, `freshAge` 15 min, 5-minute compact cookie cache; create/user-update hooks write audit logs.
- **Better Auth rate limits** (stored in DB; disabled in tests): default 120/min per IP; custom: `/sign-in/email` 5/min, `/sign-up/email` 5/10 min, `/request-password-reset` 3/10 min, `/send-verification-email` 3/5 min, `/email-otp/send-verification-otp` 5/10 min, `/sign-in/email-otp` 10/min, `/email-otp/verify-email` 10/min, `/email-otp/request-password-reset` 3/10 min, `/email-otp/reset-password` 10/min, `/phone-number/send-otp` 5/10 min, `/phone-number/verify` 10/min, `/organization/invite-member` 10/min.
- **Trusted origins:** `sparesetu://`, `TRUSTED_ORIGINS`, plus `exp://`, `exp://**`, `http://localhost:8081` outside production.
- **Plugins & routes** (base `/api/auth`):
  - **Core:** `GET /ok`, `GET /get-session`, `POST /sign-out`, `POST /sign-up/email`, `POST /sign-in/email`, `POST /sign-in/social`, `GET /callback/:id`, `GET /list-sessions`, `POST /revoke-session`, `POST /revoke-sessions`, `POST /revoke-other-sessions`, `POST /update-session`, `POST /update-user`, `POST /change-password`, `POST /change-email`, `POST /verify-email`, `POST /send-verification-email`, `POST /request-password-reset`, `POST /reset-password`, `POST /reset-password/:token`, `POST /refresh-token`, `GET /get-access-token`, `POST /list-accounts`, `POST /delete-user`, `POST /delete-user/callback`, `POST /verify-password`, `POST /account-info`, `POST /link-social`, `POST /unlink-account`, `GET /error`.
  - **Email OTP** (`email-otp` plugin; 6-digit code, 10-minute expiry; `sign-in` creates the account if new): `POST /email-otp/send-verification-otp`, `POST /sign-in/email-otp`, `POST /email-otp/verify-email`, `POST /email-otp/check-verification-otp`, `POST /email-otp/request-email-change`, `POST /email-otp/change-email`, `POST /email-otp/request-password-reset`, `POST /email-otp/reset-password`, `POST /forget-password/email-otp`.
  - **Phone number** (`phone-number` plugin; Indian mobile validation, 6-digit OTP, 10-minute expiry, 3 attempts; verification of a new number creates an account with placeholder email and marks phone verified; SMS delivered through Brevo and awaited — a Brevo failure returns `503 SMS_SEND_FAILED` so the app shows an error instead of an unreachable code step): `POST /phone-number/send-otp`, `POST /phone-number/verify`, `POST /sign-in/phone-number`, `POST /phone-number/request-password-reset`, `POST /phone-number/reset-password`.
  - **Organization** (`organization` plugin, access control = business roles above): `/organization/create`, `/organization/list`, `/organization/get-full-organization`, `/organization/get-organization`, `/organization/update`, `/organization/delete`, `/organization/set-active`, `/organization/get-active-member`, `/organization/get-active-member-role`, `/organization/list-members`, `/organization/add-team-member`, `/organization/remove-member`, `/organization/update-member-role`, `/organization/leave`, `/organization/invite-member`, `/organization/list-invitations`, `/organization/list-user-invitations`, `/organization/get-invitation`, `/organization/accept-invitation`, `/organization/reject-invitation`, `/organization/cancel-invitation`, `/organization/check-slug`, `/organization/has-permission`, `/organization/list-roles`, `/organization/get-role`, `/organization/create-role`, `/organization/update-role`, `/organization/delete-role`, `/organization/create-team`, `/organization/list-teams`, `/organization/list-user-teams`, `/organization/update-team`, `/organization/remove-team`, `/organization/add-team-member`, `/organization/remove-team-member`, `/organization/set-active-team`, `/organization/list-team-members`. Constraints: only identity-verified users can create organizations; max 5 organizations per user; 200 members per org; invitations expire in 7 days, max 50, inviting requires verified email, re-invite cancels prior pending invitations; creator role `owner`. Invitation email links to `${APP_URL}/invite/{invitationId}`.
  - **Admin** (`admin` plugin, roles = platform roles; default role `user`; admins `admin`; impersonation sessions 30 min): `/admin/list-users`, `/admin/get-user`, `/admin/create-user`, `/admin/update-user`, `/admin/set-role`, `/admin/set-user-password`, `/admin/ban-user`, `/admin/unban-user`, `/admin/remove-user`, `/admin/list-user-sessions`, `/admin/revoke-user-session`, `/admin/revoke-user-sessions`, `/admin/impersonate-user`, `/admin/stop-impersonating`, `/admin/has-permission`.
  - **Expo:** `/expo-authorization-proxy`, plus mobile deep-link callbacks handled by the expo plugin.
- Verified identity check for the REST `auth` guard is `isVerifiedIdentity`: `emailVerified === true` or `phoneNumberVerified === true`.

---

## 4. Meta (`/v1/meta`) — public

### `GET /v1/meta/areas`
Returns all industrial areas ordered by `isLive` desc, `name` asc. Row fields: `id`, `name`, `authority`, `city`, `district`, `state`, `stateCode`, `centerLat`, `centerLng`, `radiusKm`, `isLive`, `createdAt`, `updatedAt` (as stored in `industrial_area`).

### `GET /v1/meta/categories`
`cache-control: public, max-age=300`; also cached in memory for 5 minutes. Returns the category tree: each node contains all `part_category` fields (`id`, `name`, `slug`, `parentId`, `hsnHint`, `sortOrder`, timestamps) plus `children: Node[]`.

### `GET /v1/meta/enums`
`cache-control: public, max-age=3600`. Returns:

```json
{
  "businessTypes": { "manufacturer": "Factory / manufacturer", "dealer": "Dealer", "distributor": "Distributor", "repair_shop": "Repair shop", "oem_service_center": "OEM service centre" },
  "conditions": { "new": "New (sealed)", "new_old_stock": "New old stock (unused surplus)", "refurbished": "Refurbished", "used_working": "Used – working", "for_repair": "For repair / parts" },
  "urgencies": { "line_down": "Line down – need now", "urgent": "Urgent – within 24h", "planned": "Planned" },
  "units": ["piece", "set", "pair", "metre", "kg", "litre", "box", "roll"],
  "gstRates": [0, 0.25, 3, 5, 12, 18, 28],
  "paymentTerms": { "advance": "Advance", "cash_on_delivery": "Cash on delivery", "upi_on_delivery": "UPI on delivery", "credit_7": "7-day credit", "credit_15": "15-day credit", "credit_30": "30-day credit" },
  "fulfilmentModes": { "pickup": "Buyer picks up", "seller_delivery": "Seller delivers", "third_party_courier": "Courier / porter" }
}
```

---

## 5. Public Browse (`/v1/browse`)

All browse endpoints are public (no auth) and only expose **live listings**: `inventory_item.status = 'active'` with `available = quantity - reservedQuantity >= 1`, from businesses that are not in private mode (§1.8).

### Shared browse shapes

**Listing card** (used by search/items/featured):

```json
{
  "id": "inventoryItemId", "title": "...", "rawPartNumber": "6205-2RS | null",
  "brandName": "SKF | null (catalog brand name, falls back to listing brandText)",
  "categoryId": "id | null", "condition": "new", "available": 12, "unit": "piece",
  "unitPricePaise": 45000, "gstRatePercent": "18.00", "minOrderQuantity": 1,
  "thumbUrl": "url | null",
  "sellerId": "orgId", "sellerName": "...", "sellerCity": "...",
  "sellerType": "dealer", "sellerVerified": true, "sellerRating": "4.50",
  "distanceKm": 3.2, "createdAt": "..."
}
```
`distanceKm` is `null` unless `lat`+`lng` are supplied; it is rounded to 1 decimal.

**List query params** (used by `GET /search`, `GET /items`):

| Param | Type | Notes |
| --- | --- | --- |
| `q` | string 2–120 | Required on `/search` only |
| `categoryId` | Id | Matches the category or any direct child category |
| `brandId` | Id | Catalog brand filter |
| `sellerId` | Id | Organization filter |
| `condition` | `new` \| `new_old_stock` \| `refurbished` \| `used_working` \| `for_parts` | `for_parts` is accepted as a browse filter alias |
| `sellerType` | `manufacturer` \| `dealer` \| `distributor` \| `repair_shop` | |
| `verifiedOnly`, `pricedOnly` | BooleanString | |
| `priceMinPaise`, `priceMaxPaise` | number ≥ 0 | |
| `lat` 6–38, `lng` 68–98 | number | Both or neither; enables distance sort/filter |
| `sort` | `relevance` (default) \| `newest` \| `price_asc` \| `price_desc` \| `nearest` | |
| `cursor` | numeric offset string `^[0-9]{1,6}$` | Offset pagination token |
| `limit` | 1–50, default 20 | |

**Paged listing result:** `{ items: Listing[], total, sort, nextCursor, semantic }` where `semantic` is the embedding provider (`null` or `"gemini"`) and `nextCursor` is a string offset or `null`.

### `GET /v1/browse/categories`
`cache-control: public, max-age=300`. Category tree ordered by `sortOrder`, `name`. Each node contains category fields + `itemCount` (live listings in the category **and descendants**) + `children`.

### `GET /v1/browse/brands`
`cache-control: public, max-age=120`. Query `q` (optional, max 60): prefix/trigram match on name. Max 50, sorted `isVerified` desc then `name` asc.

**Response:** `[{ id, name, slug, isVerified }]`

### `GET /v1/browse/suggest`
`cache-control: public, max-age=30`. Query `q` 2–120 chars. Autocomplete over live listing titles/part numbers, categories, brands.

**Response:** array of:
- `{ type: "category", id, label }` — up to 3
- `{ type: "brand", id, label }` — up to 3 prefix matches
- `{ type: "query", id: null, label, partNumber }` — up to 8, sorted by title similarity

### `GET /v1/browse/trending`
`cache-control: public, max-age=300`. Top 10 distinct search queries from the last 14 days with `resultCount > 0`, ordered by count desc. **Response:** `string[]`.

### `GET /v1/browse/search`
Query: `q` (required, 2–120) + ListQuery. Logs the search query (lowercased, 60 chars, result count) asynchronously only on the first page (`cursor` absent). **Response:** paged listing result.

### `POST /v1/browse/search/image`
Rate limit: 20 / 10 min (`browse.search_image`). `multipart/form-data` body: `image` file max 3 MB. Query: `categoryId?`, `lat?`, `lng?`, `limit?` 1–50 default 30.

Sniffs the uploaded image; must be JPEG or PNG else `422` `"Upload the photo as JPEG or PNG"`. Embeds via Gemini and fuses image-to-image and image-to-text matches against listing photos/text.

**Response:** `{ items: Listing[], total, sort: "relevance", nextCursor: null, semantic: "gemini" }`. If Gemini is unavailable → `503 PHOTO_SEARCH_UNAVAILABLE`.

### `GET /v1/browse/items`
Query: ListQuery (no `q`). Returns paged listing result.

### `GET /v1/browse/items/:id`
Params: `id` (Id). Query: `lat?` (6–38), `lng?` (68–98). Only active listings; otherwise `404` `Item not found`.

**Response:**

```json
{
  "item": {
    // all inventory_item columns except searchVector, plus:
    "brandName": "catalog brand or brandText", "categoryName": "... | null",
    "category": { "id": "...", "name": "...", "parentId": "... | null" } , // or null
    "available": 10,
    "media": [{ "id": "mediaId", "url": "...", "width": 800, "height": 600 }]
  },
  "catalogPart": {
    // catalog part columns except searchVector, plus:
    "aliases": [{ "alias": "...", "kind": "cross_reference" }]
  },
  "seller": "publicBusiness | null",
  "otherSellers": ["Listing[] — same part from other sellers, max 10, price asc (nulls last)"],
  "similar": ["Listing[] — same category, different part, newest first, max 10"]
}
```
`catalogPart` is `null` when the listing is not linked to a catalog part; `otherSellers`/`similar` may be empty.

### `POST /v1/browse/cart/price`
Public cart re-pricing. Body:

```json
{ "lines": [{ "inventoryItemId": "Id", "quantity": 1 }] } // 1–50 lines, quantity 1–100000
```

Only active listings are considered (no availability threshold). Per-line `issue`: `null` or one of `unavailable`, `price_on_request`, `out_of_stock`, `insufficient_stock`, `below_min_order` (checked in that order: item missing → unavailable; price null → price_on_request; `available < quantity` → out_of_stock if available < 1 else insufficient_stock; quantity < minOrderQuantity → below_min_order).

**Response:**

```json
{
  "sellers": [{
    "sellerId": "orgId", "sellerName": "...", "sellerCity": "...",
    "lines": [{
      "inventoryItemId": "id", "quantity": 2,
      "listing": { /* full Listing card incl. all columns from listingBase */ },
      "issue": null,
      "subtotalPaise": 90000, "gstPaise": 16200
    }],
    "subtotalPaise": 90000, "gstPaise": 16200, "totalPaise": 106200
  }],
  "unavailable": [ /* orphan lines whose listing is missing: { inventoryItemId, quantity, listing: null, issue: "unavailable", subtotalPaise: 0, gstPaise: 0 } */ ],
  "subtotalPaise": 90000, "gstPaise": 16200, "totalPaise": 106200,
  "hasIssues": false,
  "gstIsEstimate": true
}
```
Per-seller totals only include lines without an issue; line `subtotalPaise`/`gstPaise` are still computed when the listing exists. GST is an estimate — CGST/SGST vs IGST split is fixed at checkout from seller/buyer state codes.

### `GET /v1/browse/featured`
`cache-control: public, max-age=60`. Home screen payload:

```json
{
  "newArrivals": ["Listing[] — condition=new, newest first, 12"],
  "surplusDeals": ["Listing[] — condition in new_old_stock/refurbished/used_working, newest first, 12"],
  "topSellers": [{
    "id": "orgId", "name": "...", "logo": "url|null", "businessType": "dealer",
    "city": "...", "ratingAvg": "4.50", "ordersCompleted": 10,
    "listingCount": 24
  }], // verified businesses, ordersCompleted desc, max 8
  "popularBrands": [{ "id": "brandId", "name": "...", "listingCount": 12 }] // max 10
}
```

---

## 6. Catalog (`/v1/catalog`)

### `GET /v1/catalog/brands`
Auth: `auth`. Query `q` (optional, max 60): prefix/trigram match on brand name. Max 30, ordered `isVerified` desc then `name` asc.
**Response:** `[{ id, name, slug, isVerified }]`.

### `POST /v1/catalog/brands`
Auth: `business` (`business: true`, profile required). Rate limit 20 / h (`brand.create`). Body: `{ "name": string 1–80 }`.

Slugifies `name`; if a brand with that slug exists it returns the existing brand row with **200**; otherwise inserts and returns the brand row with **201** (`id, name, slug, isVerified, createdAt, updatedAt`). DB unique conflicts map to `409`.

### `GET /v1/catalog/parts`
Auth: `auth`. Rate limit 120 / min (`catalog.search`). Query:
- `q` — string 2–80 (required)
- `categoryId`, `brandId` — optional Id filters

Fuzzy search over normalized part number, aliases and full-text, ordered by score desc, max 25.
**Response:** `[{ id, name, partNumber, brandId, brandName, categoryId, isVerified, score }]`.

### `GET /v1/catalog/parts/:id`
Auth: `auth`. Returns all `part` columns except `searchVector` and `createdByUserId`, plus `aliases: [{ alias, kind }]`. `404` `Part not found`.

### `POST /v1/catalog/parts`
Auth: `business` (`business: true`). Rate limit 30 / h (`part.create`). Any business can suggest a catalog part; staff verify later.

**Body:**

```json
{
  "name": "string 1–200",
  "partNumber": "string 1–80",
  "brandId": "Id?",
  "categoryId": "Id?",
  "description": "string ≤2000?",
  "specs": { "key(max 40)": "string ≤120 | number | boolean" },
  "hsnCode": "string ^[0-9]{4,8}$?",
  "defaultUnit": "Unit? (default piece)",
  "aliases": [{ "alias": "1–80", "kind": "local_name|cross_reference|superseded_by|oem_number" }] // max 20
}
```

- Normalized part number empty/short → `409` `"Part number is too short"`.
- Duplicate `(normalizedPartNumber, brandId or null brand)` → `409` `"This part already exists in the catalog"` with `details: { partId }`.
- Aliases with normalized length ≥ 2 are inserted (deduplicated).
- **201** `{ id }`.

---

## 7. Businesses (`/v1/businesses`)

### Profile fields (`ProfileFields`)

| Field | Type / rules |
| --- | --- |
| `businessType` | `manufacturer` \| `dealer` \| `distributor` \| `repair_shop` \| `oem_service_center` |
| `legalName` | string 1–200 |
| `tradeName` | string 1–200 (optional; cleared with `null` on PATCH) |
| `constitution` | `proprietorship` \| `partnership` \| `llp` \| `private_limited` \| `public_limited` \| `huf` \| `cooperative` \| `other` |
| `gstin` | 15 chars if present; validated (checksum/state); PAN and stateCode are derived from it; if `pan` also sent it must match the embedded PAN |
| `pan` | 10 chars if present (normalized) |
| `udyamNumber` | ≤19 chars, normalized to `UDYAM-XX-00-0000000` style |
| `addressLine1` | string 1–200 |
| `addressLine2` | string ≤200 (optional/nullable) |
| `landmark` | string ≤120 (optional/nullable) |
| `city` | 1–80 |
| `district` | 1–80 |
| `stateCode` | `^[0-9]{2}$`; required when no GSTIN; must match GSTIN state when GSTIN present; state name derived from code |
| `pincode` | `^[1-9][0-9]{5}$` |
| `lat` / `lng` | 6–38 / 68–98 |
| `industrialAreaId` | Id (optional; must exist when provided) |
| `contactPhone` | ≤20; normalized to Indian mobile (+91…), invalid → `422` `"Enter a valid Indian mobile number"` `{ field: "contactPhone" }` |
| `contactEmail` | email, ≤200 (stored lowercase) |
| `website` | URI ≤200 (optional/nullable) |
| `description` | ≤2000 (optional/nullable) |
| `operatingHours` | record of `key` → `null` or `["HH:MM","HH:MM"]` |
| `offersPickup` | boolean, default `true` |
| `offersDelivery` | boolean, default `false` |
| `deliveryRadiusKm` | 0–200, default 15 |
| `acceptsRequests` | boolean, default `true` |
| `privateMode` | boolean, default `true` for `manufacturer`, else `false` (§1.8) |
| `defaultPaymentTerms` | PaymentTerms, default `cash_on_delivery` |

Identity normalization failures return `422 UNPROCESSABLE` with `{ field }` details: `"stateCode is required when GSTIN is not provided"`, `"Unsupported state code"`, `"PAN does not match the PAN inside the GSTIN"`, `"PAN format is invalid"`, `"Udyam number must look like UDYAM-MH-20-0012345"`, `"Address state does not match GSTIN state"`, `"Invalid pincode"` (plus validator-specific GSTIN reasons).

### `POST /v1/businesses`
Auth: `auth`. Rate limit 5 / h (`business.create`). Body: `ProfileFields` + `categoryIds?: Id[]` (max 50) + `acceptTerms: boolean`.

- `acceptTerms` false → `400 BAD_REQUEST` `"You must accept the Terms of Service and Seller Agreement"`.
- Unknown `industrialAreaId` → `422` `"Unknown industrial area"` `{ field: "industrialAreaId" }`.
- Duplicate GSTIN → `409` `"A business with this GSTIN is already registered. Ask its owner to invite you."`.
- Unknown category id in `categoryIds` → `422` `"Unknown category id"` `{ field: "categoryIds" }`.
- Creates a Better Auth organization (name = `tradeName ?? legalName`, slug `<slugified-name>-<6 chars>`) with the caller as `owner`, inserts the business profile, category links, and legal acceptances for `terms_of_service`, `privacy_policy`, `seller_agreement` at the current `TERMS_VERSION` (with IP/user-agent). If anything fails the organization is deleted.

**201 Response:** `{ business: <business_profile row>, organization: <Better Auth organization> }`.

### `GET /v1/businesses/mine`
Auth: `auth`. Lists the caller's memberships.

**Response:** `[{ id, name, logo, role, verificationStatus: string|null, profileComplete: boolean, acceptsRequests: boolean|null, privateMode: boolean|null }]`.

### `GET /v1/businesses/me`
Auth: `business` (`business: true`, profile required). Returns the current business's full private data:

```json
{
  "profile": { /* business_profile row */ },
  "role": "owner",
  "permissions": { /* statements map for the role */ },
  "categories": [{ "id": "...", "name": "..." }],
  "brands": [{ "id": "...", "name": "...", "isAuthorisedDealer": true, "authorisationVerified": false }],
  "documents": [{ "id": "...", "documentType": "gst_certificate", "status": "pending", "reviewerNote": null, "createdAt": "..." }]
}
```
`permissions` resolves the first role in a comma-separated role string; unknown role yields `{}`.

### `PATCH /v1/businesses/me`
Auth: `business` + `business:update` (profile required). Body: partial `ProfileFields`; nullable fields `tradeName`, `addressLine2`, `landmark`, `website`, `description` accept `null` to clear. All omitted fields unchanged. Identity normalization runs against merged values.

- If any **legal field** (`legalName`, `constitution`, `gstin`, `pan`, `udyamNumber`, `addressLine1`, `pincode`) actually changes and the business is `verified`, status reverts to `pending`, `verificationSubmittedAt` = now, `verificationNote` = `"Legal details changed — re-verification required"`.
- Organization name is updated to `tradeName ?? legalName` when those change (or `legalName` if `tradeName` is cleared).
- Audit log `business.updated`.
- **Response:** updated business profile row.

### `PUT /v1/businesses/me/categories`
Auth: `business` + `business:update`. Body `{ "categoryIds": Id[] }` (max 50; duplicates collapsed). Unknown id → `422` `"Unknown category id"` `{ field: "categoryIds" }`. Replaces the business's category links. **Response:** `{ ok: true }`.

### `PUT /v1/businesses/me/brands`
Auth: `business` + `business:update`. Body `{ "brands": [{ "brandId": Id, "isAuthorisedDealer": boolean? }] }` (max 100; duplicate brandIds collapse). Unknown brand → `422` `"Unknown brand id"`. Replaces the business's brand links; `authorisationVerified` is preserved only when the brand remains and `isAuthorisedDealer` is still true. **Response:** `{ ok: true }`.

### `POST /v1/businesses/me/documents`
Auth: `business` + `business:submit_verification`. Rate limit 20 / h (`kyb.doc`). Body:

```json
{
  "documentType": "gst_certificate | udyam_certificate | pan_card | shop_establishment | factory_license | cancelled_cheque | other",
  "documentNumber": "string ≤40?",
  "mediaId": "Id — must be owned by this business with purpose verification_doc"
}
```
- Media not found/owned/wrong purpose → `404` `"Uploaded document not found"`.
- `gst_certificate` requires profile GSTIN (else `422` `"Add your GSTIN to the profile before uploading the GST certificate"`); document number set to the profile GSTIN.
- `udyam_certificate` normalizes `documentNumber` (or profile `udyamNumber`); missing/invalid → `422` `"Valid Udyam number required"`.
- **201 Response:** inserted `verification_document` row (`id`, `organizationId`, `documentType`, `documentNumber`, `mediaId`, `status: "pending"`, `reviewerNote`, `uploadedByUserId`, timestamps).

### `POST /v1/businesses/me/verification`
Auth: `business` + `business:submit_verification`. Submits the business profile for review.

- Already `verified` → `409` `"Business is already verified"`; already `pending` → `409` `"Verification is already under review"`.
- Requires live (non-`rejected`) documents covering: `gst_certificate` OR `udyam_certificate` OR (`pan_card` AND (`shop_establishment` OR `factory_license`)); otherwise `422` `"Upload a GST certificate, a Udyam certificate, or a PAN card together with a shop/factory licence"`.
- Sets status `pending`, `verificationSubmittedAt=now`, clears `verificationNote`; audits `business.verification_submitted`.
- **Response:** `{ "status": "pending" }`.

### `GET /v1/businesses/:id`
Auth: `business` (profile required). Params `id` = organization id. Returns public business profile plus:

```json
{
  /* all publicBusiness fields (flattened at top level) */
  "categories": [{ "id": "...", "name": "..." }],
  "brands": [{ "id": "...", "name": "...", "authorisedDealer": true }],
  "viewerIsMember": true
}
```
`brands[].authorisedDealer` reflects `businessBrand.authorisationVerified`. Missing or `suspended` business → `404` `Business not found`. So does a business in private mode, unless the caller belongs to it or an order has already named it to them.

### `GET /v1/businesses/me/members`
Auth: `business` (profile required).
**Response:** `[{ memberId, userId, name, email, role, joinedAt }]`.

### `GET /v1/businesses/roles`
Public. **Response:** map of business role name → statements object (e.g. `{ "owner": { "business": ["update","submit_verification"], ... }, ... }`).

---

## 8. Media (`/v1/media`)

Direct-to-ImageKit upload flow: request upload credentials, upload from the client, then register the file with the server. Requires ImageKit config (`IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT`); otherwise `503 STORAGE_UNAVAILABLE` `"File storage is not configured"`.

### Purpose rules

| Purpose | Allowed MIME types | Max bytes | Private |
| --- | --- | --- | --- |
| `part_image` | jpeg, png, webp, heic, heif | 8 MB | no |
| `request_image` | jpeg, png, webp, heic, heif | 8 MB | yes (a public link would hand out the photo's GPS data) |
| `request_audio` | m4a/mp4, x-m4a, m4a, aac, mpeg, 3gpp, webm, wav, x-wav | 10 MB | yes |
| `business_logo` | images | 2 MB | no |
| `avatar` | images | 2 MB | no |
| `verification_doc` | images + pdf | 10 MB | yes |
| `invoice` | images + pdf | 10 MB | yes |
| `dispute_evidence` | images + pdf + video/mp4 | 25 MB | yes |
| `message_attachment` | images + audio + pdf | 10 MB | yes |
| `import_file` | text/csv, text/plain, application/vnd.ms-excel | 5 MB | yes |

Every upload gets its own opaque folder, `/u/{48 hex chars}`. File links are seen by the other side of a deal, so the folder must not say whose file it is; the server recognises its own folders by a keyed hash (`src/lib/upload-folder.ts`).

### `POST /v1/media/upload-auth`
Auth: `business` with `allowMissingProfile` (implies `business` guard with no profile requirement). Rate limit 60 / 10 min (`media.auth`). Body `{ "purpose": Purpose }`.

**Response:**
```json
{
  "token": "uuidv7", "expire": 1760000000, "signature": "hmac...",
  "publicKey": "...", "urlEndpoint": "https://ik.imagekit.io/...",
  "folder": "/u/{48 hex chars}",
  "maxBytes": 8000000,
  "allowedMimeTypes": ["image/jpeg", "..."],
  "isPrivateFile": false
}
```
`expire` is current epoch seconds + 600 (must be < 1h per ImageKit). Upload directly to ImageKit with these auth params.

### `POST /v1/media`
Auth: `business` with `allowMissingProfile`. Rate limit 60 / 10 min (`media.register`). Body `{ "fileId": string ≤64, "purpose": Purpose }`.

Fetches file metadata from ImageKit (`getFileDetails`; invalid/missing file → `404` `"Uploaded file not found"`; ImageKit failure → `502 STORAGE_ERROR` `"Could not verify the uploaded file"`). Validations (on failure the remote ImageKit file is deleted and the request returns `422 UNPROCESSABLE`):
- `"File was uploaded to the wrong folder"` — `filePath` must be in a folder issued to this business for this purpose
- `"File type <mime> is not allowed here"`
- `"File is too large"`
- `"This file must be uploaded as private"`

Inserts a `media_asset` row (concurrent duplicate `providerFileId` handled: returns existing row if same org, else `403`).

**Response:** media asset row: `{ id, ownerUserId, organizationId, providerFileId, filePath, url, mimeType, sizeBytes, width, height, purpose, isPrivate, createdAt, updatedAt }`; for private files `url` in the response is replaced with a signed URL. Status **201** for a new asset, **200** for a duplicate registration.

### `GET /v1/media/:id/url`
Auth: `auth`. Params `id` = media asset id.
- Not found → `404` `File not found`.
- Public asset → `{ "url": "<stored url>" }`.
- Private asset → allowed if: user is staff with `verification:read`; OR member of the owning organization; OR (for purposes `invoice`, `message_attachment`, `dispute_evidence`) member of a counterparty org on the related order / thread / dispute. Otherwise `403 FORBIDDEN`.
  **Response:** `{ "url": "<signed url valid 600s>", "expiresInSec": 600 }`.

---

## 9. Inventory (`/v1/inventory`)

All inventory routes require the `business` guard (profile required, not suspended). Responses return the `inventory_item` row **without** `searchVector`.

### Item body fields (`ItemFields`)

| Field | Type / rules |
| --- | --- |
| `title` | string 1–200 (required on create) |
| `partId` | Id optional; must exist (`422` `"Unknown catalog part"` `{ field: "partId" }`), fills missing `rawPartNumber`, `normalizedPartNumber`, `brandId`, `categoryId`, `hsnCode` |
| `rawPartNumber` | string ≤80 optional; `normalizedPartNumber` is derived |
| `brandId` | Id optional |
| `brandText` | string ≤80 optional |
| `categoryId` | Id optional |
| `description` | string ≤2000 optional |
| `condition` | Condition, default `new` |
| `quantity` | integer 0–1,000,000 (required on create) |
| `unit` | Unit, default `piece` |
| `unitPricePaise` | integer 0–1e11 or `null` optional (null = price on request) |
| `gstRatePercent` | GstRate, default 18; stored as numeric string |
| `hsnCode` | `^[0-9]{4,8}$` optional |
| `minOrderQuantity` | integer 1–100000, default 1 |
| `storeLocation` | string ≤60 optional |
| `status` | `active` \| `paused` \| `out_of_stock` \| `archived` (default `active`; when `quantity = 0` and status omitted, `derive` sets `out_of_stock`) |
| `source` | `manual` \| `photo` \| `voice` (default `manual`) |
| `mediaIds` | Id[] max 8; must be owned by the business with purpose `part_image`, else `422` `"One or more images are invalid"` `{ field: "mediaIds" }` |

Creating/updating with `mediaIds` replaces the item's media links in the given order. Patches recompute derived fields and update `lastConfirmedAt = now` on PATCH.

### `GET /v1/inventory`
Auth: `business` + `inventory:read`. Query: `Pagination` (`cursor`, `limit` 1–100 default 20) + `q` (≤80, full-text + normalized PN prefix + title ILIKE) + `status` + `stale` (BooleanString; true filters `lastConfirmedAt < now - 30 days`). If `status` is omitted, archived items are excluded. Returns keyset page `{ items, nextCursor }` ordered newest-first.

### `POST /v1/inventory`
Auth: `business` + `inventory:create`. Rate limit 120 / 10 min (`inv.create`). Body: `ItemFields`. **201** stripped item row (incl. `id`, `organizationId`, derived `normalizedPartNumber`, timestamps, etc.).

### `GET /v1/inventory/search`
Auth: `business` (profile required). Rate limit 60 / min (`inv.search`). Smart Match across **other** verified businesses' live stock.

Query:
- `q` — required, 2–120 chars
- `partNumber` — ≤80 optional
- `partId` — Id optional
- `lat` 6–38 / `lng` 68–98 optional (defaults to the caller's business profile lat/lng)
- `radiusKm` 1–300 optional (default 25)
- `condition` — Condition optional
- `quantity` — number ≥1 optional (minimum available)

Excludes the caller's own organization and sellers in private mode; limit 40; only verified sellers, active stock with `available >= quantity`.

**Response:** array of stock matches:

```json
{
  "itemId": "inventoryItemId", "title": "...", "partNumber": "raw | null",
  "brand": "catalog brand or brandText | null", "condition": "new",
  "available": 5, "unit": "piece", "unitPricePaise": 10000,
  "gstRatePercent": "18.00", "lastConfirmedAt": "...",
  "sellerId": "orgId", "sellerName": "...", "sellerType": "dealer",
  "sellerRating": "4.50", "sellerRatingCount": 3, "sellerCity": "...",
  "offersDelivery": true, "distanceKm": 4.2,
  "textScore": 1.0, "score": 0.87
}
```
Score formula: `0.50·text + 0.20·distance + 0.10·freshness + 0.10·trust + 0.10·speed`.

### `GET /v1/inventory/imports/:id`
Auth: `business` + `inventory:import`. Returns the organization's `import_job` row (`id`, `organizationId`, `createdByUserId`, `filename`, `status` pending/processing/completed/failed, `totalRows`, `createdRows`, `updatedRows`, `failedRows`, `errors: [{ row, message }]`, timestamps). Missing/other org → `404` `Import not found`.

### `POST /v1/inventory/import`
Auth: `business` + `inventory:import`. Rate limit 10 / h (`inv.import`). Body `{ "filename": string 1–120, "csv": string 3–5,000,000 }`.

- `csv.length > 5_000_000` → `400` `"File too large (max 5 MB)"`.
- More than 20,001 lines → `400` `"Max 20,000 rows per import"`.
- Another job in `processing` → `409` `"Another import is still running"` with `details: { importId }`.
- Creates a `processing` job, audits `inventory.import`. Files with ≤ 300 lines run synchronously before returning; larger ones continue in the background.
- **Always 202** with the fresh `import_job` row.

**CSV handling:** UTF-8 CSV parsed by `lib/csv`. Header names are matched case-insensitively (spaces normalized):
- `part no`, `part number`, `part_no`, `partno`, `pn`, `item code`, `code`, `model`, `model no` → part number
- `description`, `item`, `name`, `item name`, `title`, `particulars`, `part name` → title (falls back to part number)
- `qty`, `quantity`, `stock`, `qty in hand`, `balance`, `closing stock` → quantity (digits/decimal parsed, floor; default 1 if blank; 0–1,000,000)
- `brand`, `make`, `manufacturer`, `company` → brandText (resolved to existing brand by slug when present)
- `price`, `rate`, `unit price`, `mrp`, `selling price` → rupee price, converted ×100 to paise (null if blank)
- `condition`, `status` → mapped words (`new`/`fresh`/`sealed` → new; `nos`/`surplus`/`unused` → new_old_stock; `refurbished`/`refurb`/`reconditioned` → refurbished; `used`/`used working`/`second hand` → used_working; `repair`/`faulty`/`scrap` → for_repair); unrecognized/blank → new
- `unit`, `uom`, `units` → mapped (`pc`/`pcs`/`nos`/`no`/`piece`/`pieces`/`ea` → piece; sets → set; `pr` → pair; `m`/`mtr`/`meter` → metre; `kgs` → kg; `l`/`ltr` → litre; box; roll); default piece
- `hsn`, `hsn code`, `hsn/sac` → hsnCode (4–8 digits else null)
- `gst`, `gst %`, `gst rate`, `tax %` → one of allowed GST rates, default 18
- `location`, `bin`, `rack` → storeLocation (≤60)

Errors: missing title/PN (`"Missing description / part number"`), non-numeric qty (`"Invalid quantity"`), bad range, invalid price; up to 500 errors stored. Upsert key: same org + condition + normalized part number (or title if no PN) among non-archived items → updates existing (quantity becomes `max(parsed qty, reservedQuantity)`, refreshes `lastConfirmedAt`, sets `importJobId`), else inserts with `source: "csv_import"`. If no title/PN column is found the job fails with row-1 error `"Could not find a description or part number column"`. Any unexpected job error marks the job `failed`.

### `POST /v1/inventory/confirm`
Auth: `business` + `inventory:update`. Body `{ "ids"?: Id[] max 1000 }`. Sets `lastConfirmedAt = now` for the given ids belonging to this org, or all `active` items when `ids` is omitted. **Response:** `{ confirmed: number }`.

### `GET /v1/inventory/recommendations`
Auth: `business` + `inventory:read`. Rate limit 60 / min (`inv.recommendations`). Query `limit` 1–30 default 10.

Heuristic stock suggestions (see `docs/stock-recommendations.md`): demand from nearby requests in last 90 days (radius = clamp(deliveryRadiusKm, 25–100)), own non-cancelled sales last 180 days, and stock gap; items with enough stock are omitted; sorted by score desc.

**Response:**

```json
{
  "generatedAt": "ISO timestamp",
  "radiusKm": 25,
  "demandWindowDays": 90,
  "salesWindowDays": 180,
  "items": [{
    "key": "pn:6205|title:...", "title": "...", "partNumber": "... | null", "brandText": "... | null", "unit": "piece",
    "suggestedQuantity": 8, "availableQuantity": 0, "gapQuantity": 8,
    "score": 12.5,
    "source": "nearby_demand | sales_history | demand_and_sales",
    "listingStatus": "none | out_of_stock | low | in_stock",
    "inventoryItemId": "existing item id | null",
    "signals": {
      "requestsLast90d": 3, "ownRequestsLast90d": 0, "lineDownRequests": 1,
      "unmetRequests": 1, "requestedQuantity": 12, "ordersLast180d": 2,
      "unitsSoldLast180d": 4
    }
  }]
}
```

### `GET /v1/inventory/:id`
Auth: `business` + `inventory:read`. Params `id`. Returns stripped item + `media: [{ id, url }]` ordered by `sortOrder`. Missing/other org → `404` `Inventory item not found`.

### `PATCH /v1/inventory/:id`
Auth: `business` + `inventory:update`. Body: partial `ItemFields` (all optional). 
- `quantity < reservedQuantity` → `422` `"<N> units are reserved by open orders; quantity can't go below that"`.
- Recomputes derived fields, sets `lastConfirmedAt = now`, replaces media if `mediaIds` supplied.
- **Response:** updated stripped item.

### `DELETE /v1/inventory/:id`
Auth: `business` + `inventory:delete`.
- `reservedQuantity > 0` → `409` `"This item has open orders"`.
- If any order references the item → sets `status = "archived"` (legal trail) and returns `{ ok: true, archived: true }`.
- Otherwise deletes the row and returns `{ ok: true, archived: false }`.

---

## 10. Requests (`/v1/requests`)

A request is a buyer's "I need X". Creating one returns instant in-stock matches and broadcasts an alert wave to the best suppliers. Requests are `part_request` rows minus `searchVector` when "stripped".

Supplier visibility rule (`supplierCanSee`): supplier is not the owning business, AND either a `request_recipient` row exists for it, OR the haversine distance from the request coordinates to the supplier's profile is `<= max(request.searchRadiusKm, supplierProfile.deliveryRadiusKm)`.

### Request create body (`CreateBody`)

```json
{
  "title": "string 1–200",
  "description": "string ≤3000 (optional)",
  "partId": "Id?",
  "rawPartNumber": "string ≤80?",
  "brandId": "Id?",
  "brandText": "string ≤80?",
  "categoryId": "Id?",
  "machineInfo": "string ≤300?",
  "quantity": 1,
  "unit": "Unit?",
  "acceptableConditions": ["Condition"], // optional, 1–5 items
  "acceptEquivalents": true,
  "urgency": "line_down | urgent | planned", // default urgent
  "neededBy": "ISO date?",
  "maxBudgetPaise": 100000,
  "deliveryPreference": "pickup | delivery | either", // default either
  "lat": 21.1,
  "lng": 79.0,
  "searchRadiusKm": 25, // 2–300
  "mediaIds": ["Id"] // max 6
}
```

### `POST /v1/requests`
Auth: `business` + `request:create`. Rate limit 20 / h (`request.create`).

Behavior & validation:
- Open/quoted request cap: `50` for verified businesses, `3` for others → `422` `"Too many open requests — close some first"` or `"Unverified businesses can have 3 open requests. Get verified to post more."`
- `lat` and `lng` must both be given or both omitted (`422` `"Provide both lat and lng, or neither"`); default to profile coordinates.
- `neededBy` earlier than now − 60 s → `422` `"neededBy is in the past"`.
- `partId` must exist (`422` `"Unknown catalog part"` `{ field: "partId" }`), and supplies defaults: `rawPartNumber`, `brandId`, `categoryId`, `unit`.
- `mediaIds` must be owned by this business with purpose `request_image` or `request_audio`, else `422` `"One or more attachments are invalid"` `{ field: "mediaIds" }`; at most one `request_audio` (`422` `"Attach only one voice note per request"`).
- Defaults: `urgency = urgent`; `acceptableConditions = ["new","new_old_stock"]`; `acceptEquivalents = true`; `deliveryPreference = either`; `unit = catalog.defaultUnit ?? "piece"`; `normalizedPartNumber` derived from final raw PN; `code = REQ-XXXXXX`.
- `searchRadiusKm` default by urgency: `line_down` 30, `urgent` 25, `planned` 60.
- Expiry by urgency: `line_down` 24 h, `urgent` 72 h, `planned` 14 days.
- `buyerHidden` is copied from the business's `privateMode`.
- Private businesses that match are alerted on top of the wave and are not included in `recipientsCount` or `inStockNearby` (§1.8).
- Attaches media in order; dispatches **wave 1** alerting up to 5 best suppliers (stock matches first, then likely suppliers by category/brand/distance, max 60 recipients total across waves) and notifies them (in-app, plus email/SMS for relevant alerts); audits `request.created`.

**201 Response:** `{ request: <stripped part_request row>, inStockNearby: <StockMatch[] from findStock, filtered textScore>=0.3, max 20> }`.

### Background waves / sweeper
Jobs run in-process (`src/jobs/sweeper.ts`, disabled with `DISABLE_JOBS=true`): open requests with no quotes auto-widen in waves up to 4 total waves and radius up to 150 km, delay by urgency (`line_down` 10 min, `urgent` 30 min, `planned` 120 min); follow-up waves alert up to 10 new suppliers; expiring requests/quotes/orders are swept by the same job system.

### `GET /v1/requests`
Auth: `business` + `request:read`. Buyer's own requests. Query: `Pagination` + `status?` (`open|quoted|ordered|fulfilled|cancelled|expired`). Keyset page of stripped request rows, newest first.

### `GET /v1/requests/incoming`
Auth: `business` + `quote:read`. Supplier inbox: requests routed to this business (`request_recipient`). Query: `Pagination` + `all?` (BooleanString). By default only `open`/`quoted`, not declined, not expired; `all=true` drops those filters. Sorted line_down first, then newest (`id desc`).

**Response page items:**

```json
{
  "id": "requestId", "code": "REQ-XXXXXX", "title": "...", "rawPartNumber": "...|null",
  "brandText": "...|null", "quantity": 2, "unit": "piece",
  "urgency": "urgent", "status": "open", "neededBy": "...|null", "expiresAt": "...",
  "createdAt": "...", "quotesCount": 0,
  "reason": "stock_match | catalog_match | category_dealer | nearby_supplier",
  "distanceKm": 4.2, "matchedItemId": "...|null",
  "seenAt": "...|null", "declinedAt": "...|null",
  "buyerName": "...", "buyerVerified": true,
  "buyerHidden": false, // true: buyerName is "Buyer (name hidden)", distanceKm is null
  "myQuoteStatus": "submitted | ... | null"
}
```

### `GET /v1/requests/nearby`
Auth: `business` + `quote:read`. Rate limit 30 / min (`request.nearby`). Open/quoted, unexpired requests from other businesses within radius. Query: `radiusKm?` 1–200 (default `max(business.deliveryRadiusKm, 25)`), `categoryId?`. Max 50, sorted line_down first then distance.

**Response:** array of `{ id, code, title, rawPartNumber, brandText, quantity, unit, urgency, categoryId, expiresAt, quotesCount, buyerHidden, distanceKm }`. `distanceKm` is `null` for a hidden buyer.

### `GET /v1/requests/:id`
Auth: `business` + `request:read`. Two views depending on caller:

**Buyer (own request):**
```json
{
  "view": "buyer",
  "request": { /* stripped request + brandName, media: [{ id, url, mimeType }] (private URLs signed 600s) */ },
  "quotes": [{
    /* all quote columns; without organizationId, createdByUserId, inventoryItemId while sellerHidden */
    "sellerHidden": false,
    "seller": "publicBusiness (logo null, slug \"\") | hiddenBusiness",
    "distanceKm": 4.2, // null while sellerHidden
    "requiresApproval": false,
    "substituteCheck": { "requiresApproval": false, "verified": null, "comparison": null, "why": [], "warning": null }
  }]
}
```
Quotes are ordered by `etaMinutes` asc.

**Supplier (routed or within reach):**
```json
{
  "view": "supplier",
  "request": {
    /* stripped request minus maxBudgetPaise/lat/lng, plus brandName, media, distanceKm; while buyerHidden also minus organizationId/createdByUserId */
    "buyerHidden": false,
    "inDeliveryArea": true // inside this supplier's deliveryRadiusKm; null if it doesn't deliver
  },
  "buyer": "publicBusiness | hiddenBusiness | null",
  "myQuote": { /* latest quote by this supplier or null; the substitute approver's name and note are null while buyerHidden */ },
  "routing": { /* request_recipient row or null: { requestId, organizationId, reason, matchScore, distanceKm, matchedItemId, wave, seenAt, declinedAt, declineReason, createdAt } */ }
}
```
Marks `request_recipient.seenAt` for the supplier if unset. If the caller is neither owner nor allowed supplier → `404` `Request not found`.

### `GET /v1/requests/:id/matches`
Auth: `business` + `request:read`. Rate limit 30 / min (`request.matches`). Owner only (`404` `Request not found` otherwise). Runs `findStock` for the request: text = title + brandText, partNumber, partId, request lat/lng, radius = `searchRadiusKm`, acceptable conditions, excludes own org. Default limit 30. **Response:** `StockMatch[]`.

### `PATCH /v1/requests/:id`
Auth: `business` + `request:update`. Owner only. Only statuses `open`/`quoted`, else `409` `"Only open requests can be edited"`. Body: partial `{ title (1–200), description (≤3000), rawPartNumber (≤80), brandText (≤80), machineInfo (≤300), quantity (1–100000), neededBy (date), maxBudgetPaise (Paise), acceptableConditions (Condition[] 1–5) }`. Recomputes `normalizedPartNumber` when `rawPartNumber` changes. **Response:** updated stripped request.

### `POST /v1/requests/:id/widen`
Auth: `business` + `request:update`. Rate limit 10 / h (`request.widen`). Owner only. Only `open`/`quoted`, else `409` `"Request is closed"`. Body `{ "radiusKm": number 2–300 }`; must be greater than current `searchRadiusKm`, else `422` `"New radius must be larger than the current one"`. Sets request radius, updates `waveCount`, alerts up to 20 new suppliers in wave `waveCount + 1` and updates `lastWaveAt`/`recipientsCount`. **Response:** `{ request: stripped, inStockNearby: StockMatch[] }`.

### `POST /v1/requests/:id/cancel`
Auth: `business` + `request:cancel`. Owner only. Only `open`/`quoted`, else `409` `"Request is already <status>"`. Body `{ "reason": "found_elsewhere" | "repaired_in_house" | "no_longer_needed" | "wrong_details" | "other" }`. Sets request `status = cancelled`, `closedReason = reason`; all `submitted` quotes become `expired` with `rejectionReason = "Request cancelled by buyer"`; audits `request.cancelled`. **Response:** `{ ok: true }`.

### `POST /v1/requests/:id/decline`
Auth: `business` + `quote:create`. Supplier only; requires an existing `request_recipient` row for this business, else `403` `"This request was not sent to your business"`. Body `{ "reason": "not_in_stock" | "dont_deal_in_this" | "too_far" | "other" }`. Sets `declinedAt = now` and `declineReason`. **Response:** `{ ok: true }`.

---

## 11. Quotes (`/v1/requests/:id/quotes`, `/v1/quotes/*`)

A **quote row** contains: `id`, `requestId`, `organizationId` (seller), `createdByUserId`, `inventoryItemId`, `partDescription`, `partNumber`, `brandText`, `isEquivalent`, `condition`, `quantity`, `unitPricePaise`, `gstRatePercent`, `hsnCode`, `deliveryFeePaise`, `fulfilmentMode`, `etaMinutes`, `warrantyDays`, `paymentTerms`, `notes`, `validUntil`, `status`, `rejectionReason`, `substituteApprovedByUserId`, `substituteApprovedByName`, `substituteApproverRole`, `substituteApprovedAt`, `substituteApprovalNote`, `createdAt`, `updatedAt`.

### `POST /v1/requests/:id/quotes`
Auth: `business` + `quote:create` + `verified: true` (business must be KYB-verified). Rate limit 60 / 10 min (`quote.create`). Params `id` = request id.

**Body:**

```json
{
  "inventoryItemId": "Id?",
  "partDescription": "string 1–300",
  "partNumber": "string ≤80?",
  "brandText": "string ≤80?",
  "isEquivalent": false,
  "condition": "Condition",
  "quantity": 1,
  "unitPricePaise": 10000,
  "gstRatePercent": 18,
  "hsnCode": "string ^[0-9]{4,8}$ (optional)",
  "deliveryFeePaise": 0,
  "fulfilmentMode": "pickup | seller_delivery | third_party_courier",
  "etaMinutes": 120, // 0–43200
  "warrantyDays": 0, // 0–3650
  "paymentTerms": "PaymentTerms?",
  "notes": "string ≤1000?",
  "validForHours": 24 // 1–168
}
```

Validations & behavior:
- Request missing or not visible to supplier (`supplierCanSee`) → `404` `Request not found`.
- Request not `open`/`quoted` or expired → `409` `"This request is no longer accepting quotes"`.
- `condition` not in buyer's `acceptableConditions` → `422` `"Buyer accepts only: ..."` `{ field: "condition" }`.
- `isEquivalent` true but buyer `acceptEquivalents = false` → `422` `"Buyer wants the exact part, not an equivalent"`.
- `quantity > request.quantity` → `422` `"Buyer needs <n>; you can't quote more"` `{ field: "quantity" }`.
- `fulfilmentMode = pickup` when buyer wants `delivery` → `422` `"Buyer needs delivery"`; non-pickup when buyer wants `pickup` → `422` `"Buyer will pick up"`.
- `seller_delivery`: profile must `offersDelivery` (`422` `"Enable delivery in your business profile first"`) and buyer distance must be ≤ `deliveryRadiusKm` (`422` `"Buyer is X km away, outside your Y km delivery radius"`; no distance is given for a hidden buyer).
- `sellerHidden` is copied from the business's `privateMode`.
- Linked `inventoryItemId`: must belong to seller and be `active` (`422` `"Linked stock item is not active"` `{ field: "inventoryItemId" }`) with available ≥ quoted quantity (`422` `"Only N available in that stock item"`).
- `validUntil = min(now + validForHours (default 24h), request.expiresAt, now + 7 days)`.
- Inserts quote with `gstRatePercent` default `"18"`, `deliveryFeePaise` default 0, `warrantyDays` default 0, `paymentTerms` default supplier's `defaultPaymentTerms`, `status: "submitted"`.
- In the same transaction: increments `partRequest.quotesCount`; sets request status `quoted` if it was `open`; upserts a `request_recipient` row (`reason: "nearby_supplier"`, `seenAt: now`) for the supplier if absent. Only one live (`submitted`) quote per supplier per request is allowed (partial unique index; withdrawing allows re-quoting).
- Notifies buyer (`quote.new`, email too for line-down requests) and audits `quote.submitted`.
- **201 Response:** the quote row.

### `GET /v1/quotes/mine`
Auth: `business` + `quote:read`. Query: `Pagination` + `status?` (`submitted|accepted|rejected|withdrawn|expired`). Keyset page ordered newest-first; each item is the quote row plus `request: { title, code, status }`.

### `POST /v1/quotes/:id/withdraw`
Auth: `business` + `quote:withdraw`. Supplier owns quote and quote must be `submitted`, else `409` `"Only submitted quotes can be withdrawn"`. Sets `status = "withdrawn"`; decrements request `quotesCount` (floor 0); audits `quote.withdrawn`. **Response:** `{ ok: true }`.

### `POST /v1/quotes/:id/reject`
Auth: `business` + `purchase:reject_quote`. Quote must belong to one of the caller's requests else `404` `Quote not found`; status must be `submitted` else `409` `"Quote is <status>"`. Body `{ "reason"?: string ≤300 }`. Sets `status = "rejected"`, `rejectionReason = reason`, notifies seller (`quote.rejected`). **Response:** `{ ok: true }`.

### `POST /v1/quotes/:id/approve-substitute`
Auth: `business` + `purchase:approve_substitute` (typically technician/maintenance, owner/admin). Rate limit 30 / 10 min (`quote.approve_substitute`). Body `{ "note"?: string ≤300 }`.

- Quote must belong to the caller's request (`404` `Quote not found`), be `submitted` (else `409` `"Quote is <status>"`), request must be `open`/`quoted` (else `409` `"Request is <status>"`).
- Evaluates `evaluateQuoteSubstitute`; if it does not require technician approval → `422` `"This offer is not a substitute and does not need technician approval"`.
- Records `substituteApprovedByUserId`, `substituteApprovedByName`, `substituteApproverRole = biz.role`, `substituteApprovedAt`, `substituteApprovalNote`; audits `quote.substitute_approved`.
- **Response:** updated quote row.

### `POST /v1/quotes/:id/accept`
Auth: `business` + `purchase:accept_quote`. Rate limit 30 / 10 min (`quote.accept`). Body `{ "buyerPoNumber"?: string ≤60, "deliveryAddress"?: string ≤400 }`.

Runs `acceptQuote` in one transaction:
- Quote missing or request not owned by caller → `404` `Quote not found`.
- Quote status not `submitted` → `409` `"Quote is <status>"`; quote expired → `409` `"Quote has expired"`; request not `open`/`quoted` → `409` `"Request is <status>"`.
- Substitute/equivalence requiring approval and not yet approved → `409` `TECHNICIAN_APPROVAL_REQUIRED` `"A technician must approve this substitute before ordering"`.
- Counterparty checks: seller must be verified (`403 SELLER_NOT_VERIFIED` `"Seller is not verified"`); buyer must be `verified` or `pending` (`403 BUYER_NOT_VERIFIED` `"Submit your business for verification before placing orders"`).
- Reserves stock if quote links an inventory item (atomic update; failure → `409` `"Not enough stock available any more"`).
- Computes GST totals from buyer/seller state codes (intra-state CGST+SGST split, inter-state IGST; delivery fee is part of taxable value). Creates order (code `ORD-XXXXXXX`, snapshots of both parties + part, delivery address defaults to buyer snapshot address, delivery lat/lng = request lat/lng, expectedAt = now + `etaMinutes`, hashed 6-digit handover code, `substituteApproval` snapshot if applicable), marks quote `accepted`, adds `order_event` (`toStatus: placed`, note `Accepted quote <quoteId>`).
- If total ordered quantity for the request ≥ request quantity, sets request `status = "ordered"` and rejects remaining `submitted` quotes with `rejectionReason = "Buyer chose another offer"`.
- Attaches any request thread for this seller to the new order (`thread.orderId`).
- Route notifies seller (`order.placed` + SMS/email) and audits `order.placed`.

**201 Response:** `{ order: presented order, handoverCode: "123456" }`.

---

## 12. Orders (`/v1/orders`)

"Presented" order (used by order endpoints): all `order` columns **minus** `handoverCodeHash` and `handoverAttempts`, plus `side: "buyer" | "seller" | null` relative to the acting organization and `sellerHidden` (the seller of an unnamed offer hasn't confirmed yet).

While `sellerHidden` is true the buyer gets `sellerOrganizationId`, `inventoryItemId`, `invoiceMediaId` and the seller's ids in `events` as `null`, and a placeholder `sellerSnapshot`/`counterparty`. The seller sees the buyer in full: this is its last look before confirming. Until then online payment and invoice upload return `409`, and confirming needs both `order:fulfil` and `order:cancel`.

Order row columns include: `id`, `code` (`ORD-…`), `buyerOrganizationId`, `sellerOrganizationId`, `requestId`, `quoteId`, `inventoryItemId`, `placedByUserId`, `status`, `fulfilmentMode`, `quantity`, `unit`, `unitPricePaise`, `gstRatePercent`, `subtotalPaise`, `cgstPaise`, `sgstPaise`, `igstPaise`, `deliveryFeePaise`, `totalPaise`, `currency`, `paymentTerms`, `paymentStatus`, `buyerPoNumber`, `sellerInvoiceNumber`, `invoiceMediaId`, `buyerSnapshot`, `sellerSnapshot`, `partSnapshot` (`{ description, partNumber, brand, condition, hsnCode, isEquivalent }`), `substituteApproval`, `deliveryAddress`, `deliveryLat`, `deliveryLng`, `handoverCodeHash`, `handoverAttempts`, `expectedAt`, `confirmedAt`, `readyAt`, `dispatchedAt`, `deliveredAt`, `completedAt`, `cancelledAt`, `cancelledByOrganizationId`, `cancelReason`, `createdAt`, `updatedAt`.

### Order state machine

Allowed status transitions by actor side (`TRANSITIONS`):

| From | To (allowed sides) |
| --- | --- |
| `placed` | `confirmed` (seller); `cancelled` (buyer, seller, staff) |
| `confirmed` | `ready_for_pickup` (seller); `out_for_delivery` (seller); `cancelled` (buyer, seller, staff) |
| `ready_for_pickup` | `delivered` (seller); `cancelled` (buyer, seller, staff) |
| `out_for_delivery` | `delivered` (seller); `cancelled` (seller, staff) |
| `delivered` | `completed` (buyer, staff); `disputed` (buyer, seller) |
| `disputed` | `completed` (staff); `cancelled` (staff) |
| `completed` | `disputed` (buyer, seller) |
| `cancelled` | — |

Transition effects:
- Requires handover code for `delivered` (SHA-256 match against stored hash; wrong code increments `handoverAttempts` and returns `422` `"Handover code is incorrect"`; at 5 attempts → `423 HANDOVER_LOCKED` `"Too many wrong codes. Ask the buyer to generate a new code."`).
- Non-staff `disputed` or `cancelled` requires non-empty `note` (`422` `"Please give a reason"`).
- `disputed` from `completed` only within 7 days of `deliveredAt` (`409` `"Disputes can be raised up to 7 days after delivery"`; delivered orders auto-complete after the 48-hour dispute window via the sweeper).
- Allowed transitions that include the caller's side but not the requested side (e.g. buyer trying `confirmed`) → `403` `"Only the seller can do this"` (allowed sides joined with ` or `). Invalid transition → `409` `"Can't move an order from <from> to <to>"`.
- Sets timestamp fields (`confirmedAt`, `readyAt`, `dispatchedAt`, `deliveredAt`, `completedAt`, `cancelledAt`), sets `cancelReason` + `cancelledByOrganizationId` on cancel, inserts `order_event` (`fromStatus`, `toStatus`, `note`, actor).
- Delivered/cancelled closes any open rider delivery (status `delivered`/`cancelled`, timestamp) and appends a `delivery_event`.
- Stock: cancelling a `placed`/`confirmed`/`ready_for_pickup`/`out_for_delivery` order releases reserved quantity; `delivered` decrements both `quantity` and `reservedQuantity` (floor 0) and sets `out_of_stock` if quantity reaches 0.
- `completed` (from non-disputed) increments `ordersCompleted` on both businesses; seller cancellation increments seller's `ordersCancelledBySelf`.
- Requests: `delivered`/`completed` sets linked request `ordered` → `fulfilled`; `cancelled` re-opens linked `ordered`/`fulfilled` unexpired requests to `quoted` (if quotesCount > 0) or `open`, puts back the still-valid offers that were closed with `"Buyer chose another offer"`, and closes the offer behind the order (`withdrawn` if the seller cancelled, else `rejected`).

### `GET /v1/orders`
Auth: `business` + `order:read`. Query: `Pagination` + `side?` (`buyer|seller|any`, default any) + `active?` (BooleanString; active = `placed, confirmed, ready_for_pickup, out_for_delivery, delivered, disputed`) + `status?`. Keyset page of presented orders, newest first.

### `POST /v1/orders`
Auth: `business` + `purchase:place_order`. Rate limit 30 / 10 min (`order.create`). Direct purchase from a priced listing (no request).

**Body:**

```json
{
  "inventoryItemId": "Id",
  "quantity": 1, // 1–100000
  "fulfilmentMode": "pickup | seller_delivery | third_party_courier",
  "buyerPoNumber": "string ≤60?",
  "deliveryAddress": "string ≤400?"
}
```

`buyListing` validation/errors:
- Listing missing or not `active` → `404` `Listing not found`.
- Own listing → `422` `"You can't buy from your own business"`.
- `unitPricePaise = null` → `422` `"This listing is price-on-request; post a request instead"`.
- `quantity < minOrderQuantity` → `422` `"Minimum order is <n>"`.
- Seller not verified → `403 SELLER_NOT_VERIFIED`; buyer not verified/pending → `403 BUYER_NOT_VERIFIED`.
- `seller_delivery` when seller has `offersDelivery = false` → `422` `"This seller does not deliver"`.
- Atomic stock reservation failure → `409` `"Not enough stock available any more"`.
- Order creation: GST totals with `deliveryFeePaise = 0`; `paymentTerms = seller.defaultPaymentTerms`; delivery address defaults to buyer snapshot address; delivery lat/lng = buyer profile lat/lng; snapshot of part from listing (`isEquivalent: false`); handover code generated; initial `order_event` (`placed`, `"Direct purchase from listing"`).
- Route notifies seller (`order.placed` + SMS/email) and audits `order.placed`.

**201 Response:** `{ order: presented order, handoverCode }`.

### `POST /v1/orders/checkout`
Auth: `business` + `purchase:place_order`. Rate limit 10 / 10 min (`order.checkout`). Body:

```json
{
  "lines": [{ "inventoryItemId": "Id", "quantity": 1, "fulfilmentMode": "pickup|seller_delivery|third_party_courier" }], // 1–30
  "buyerPoNumber": "string ≤60?",
  "deliveryAddress": "string ≤400?"
}
```

Each line calls `buyListing` in its own transaction; failures are captured per line without aborting other lines. **Status 201 if at least one order was placed, else 422.**

**Response:**

```json
{
  "placed": [{ "inventoryItemId": "Id", "order": { /* presented */ }, "handoverCode": "123456" }],
  "failed": [{ "inventoryItemId": "Id", "error": "message" }]
}
```

### `GET /v1/orders/:id`
Auth: `business` + `order:read`. Caller must be buyer or seller (`404` `Order not found` otherwise).

**Response:**

```json
{
  "order": { /* presented */ },
  "counterparty": { /* PartySnapshot: sellerSnapshot if caller is buyer, else buyerSnapshot */ },
  "delivery": { /* PresentDelivery or null */ },
  "events": [ /* order_event rows ordered by createdAt asc */ ],
  "reviews": [ /* review rows for this order */ ],
  "disputes": [ /* dispute rows for this order */ ],
  "canReview": true, // completed AND caller's org has not reviewed
  "onlinePaymentsEnabled": false
}
```

### `POST /v1/orders/:id/status`
Auth: `business` (profile required) + manual role check: target `completed` requires `order:receive`; `cancelled` requires `order:cancel`; all other statuses require `order:fulfil`. Rate limit 30 / 5 min (`order.status`). Body:

```json
{
  "status": "confirmed | ready_for_pickup | out_for_delivery | delivered | completed | cancelled",
  "note": "string ≤500?",
  "handoverCode": "6 digits ^[0-9]{6}$?"
}
```

Runs state machine transition with caller's side; notifies counterparty (`order.status`) and audits `order.<status>`. **Response:** presented order after transition. Errors per state machine rules above.

### `POST /v1/orders/:id/handover-code`
Auth: `business` + `order:receive`. Rate limit 5 / h (`order.code`). Buyer regenerates the 6-digit handover code; only for own orders in `placed`/`confirmed`/`ready_for_pickup`/`out_for_delivery`, else `409` `"Handover code can only be regenerated for active orders"`. Resets `handoverAttempts = 0`. **Response:** `{ "handoverCode": "123456" }`.

### `POST /v1/orders/:id/invoice`
Auth: `business` + `order:fulfil`; caller must be the **seller** (`403` `"Only the seller attaches the invoice"`). Cancelled order → `409` `"Order is cancelled"`. Body `{ "mediaId": Id, "invoiceNumber": "string 1–16 ^[A-Za-z0-9/-]+$" }`. `mediaId` must be owned by seller with purpose `invoice`, else `404` `"Invoice file not found"`. Sets `invoiceMediaId` and `sellerInvoiceNumber`. **Response:** presented order.

### `POST /v1/orders/:id/payment`
Auth: `business` + `order:fulfil`; seller only (`403` `"Only the seller records payment received"`). Body `{ "paymentStatus": "unpaid|partially_paid|paid", "reference": "string ≤60?" }`. Updates `order.paymentStatus` and inserts an `order_event` note (`Payment marked <status> (ref <reference>)`). **Response:** presented order.

### `POST /v1/orders/:id/reviews`
Auth: `business` + `review:create`. Caller must be buyer or seller on the order. Order must be `completed`, else `409` `"You can review after the order is completed"`. Body `{ "rating": 1..5, "partAsDescribed"?: boolean, "onTime"?: boolean, "comment"?: string ≤1000 }`. Creates review with `revieweeOrganizationId = counterparty`; duplicate review by same org for same order violates unique index → `409`. Recomputes reviewee's `ratingAvg` (2 decimals) and `ratingCount` from all reviews. **201 Response:** review row (`id`, `orderId`, `reviewerOrganizationId`, `revieweeOrganizationId`, `reviewerUserId`, `rating`, `partAsDescribed`, `onTime`, `comment`, `createdAt`).

### `POST /v1/orders/:id/disputes`
Auth: `business` + `order:dispute`. Rate limit 5 / h (`dispute.create`). Body:

```json
{
  "reason": "wrong_part | damaged | not_delivered | counterfeit | quantity_mismatch | price_mismatch | other",
  "description": "string 1–2000",
  "evidenceMediaIds": ["Id"] // max 10, owned by caller with purpose dispute_evidence
}
```
Invalid evidence → `422` `"Invalid evidence files"`. Runs transition to `disputed` with note `<reason>: <description>` (so state-machine rules apply: only from `delivered`/`completed`, and completed only within 7 days; side must be buyer or seller). Inserts `dispute` row (`id`, `orderId`, `raisedByOrganizationId`, `raisedByUserId`, `reason`, `description`, `evidenceMediaIds`, `status: "open"`, `resolution`, `resolvedByUserId`, `resolvedAt`, `createdAt`), notifies counterparty (`order.disputed`), audits `dispute.raised`. **201 Response:** dispute row.

---

## 13. Delivery & Tracking

### PresentDelivery (order screens)

```json
{
  "id": "deliveryId", "orderId": "...", "status": "booked|picked_up|in_transit|delivered|cancelled",
  "riderName": "...", "riderPhone": "+91...", "vehicleNumber": "... | null",
  "pickupLabel": "... | null", "pickupLat": 21.1, "pickupLng": 79.0,
  "dropLabel": "... | null", "dropLat": 21.2, "dropLng": 79.1,
  "currentLat": 21.15, "currentLng": 79.05,
  "lastLocationAt": "... | null", "locationNote": "... | null",
  "distanceRemainingKm": 3.4, // rounded to 1 decimal, null if no current or drop coords
  "trackingToken": "...", "trackingUrl": "https://origin/track/<token>",
  "bookedByUserId": "...", "startedAt": "...", "deliveredAt": "...", "cancelledAt": "...",
  "createdAt": "...", "updatedAt": "..."
}
```

### PublicDelivery (public tracking feed)

```json
{
  "status": "...", "riderName": "...", "riderPhone": "...", "vehicleNumber": "...",
  "pickupLabel": "...", "pickupLat": null, "pickupLng": null,
  "dropLabel": "...", "dropLat": null, "dropLng": null,
  "currentLat": null, "currentLng": null, "lastLocationAt": null, "locationNote": null,
  "distanceRemainingKm": null, "startedAt": null, "deliveredAt": null, "cancelledAt": null,
  "bookedAt": "..."
}
```
`dropLabel` falls back to `order.deliveryAddress`; `dropLat`/`dropLng` fall back to order coordinates. No internal user ids/tokens.

### `POST /v1/orders/:id/delivery`
Auth: `business` + `order:fulfil`; seller only (`403` `"Only the seller books a rider"`). Rate limit 30 / 10 min (`order.delivery.book`). Body `{ "riderName": string 1–80, "riderPhone": string 6–20, "vehicleNumber"?: string ≤30 }`.

- Order is `pickup` mode → `422` `"This order is for pickup; rider booking is only for delivery orders"`.
- Order status must be `confirmed` or `out_for_delivery`: if `placed` → `409` `"Confirm the order before booking a rider"`; other statuses → `409` `"Order is <status>"`.
- Rider name trimmed must be non-empty (`422` `"Rider name is required"`); phone normalized to Indian mobile (`422` `"Enter a valid 10-digit rider mobile number"`).
- Existing delivery with status `delivered` → `409` `"Delivery is already completed"`.
- If order is `confirmed`, transitions it to `out_for_delivery` (`note: "Rider <name> booked"`).
- First booking creates `order_delivery` (tracking token = 32-char hex from UUID v4 sans dashes, pickup label = seller trade/legal name, pickup coords = seller profile, drop coords = order delivery lat/lng, status `booked`) + `delivery_event` (`booked`). Subsequent bookings update rider details; if existing delivery was `cancelled`, resets status to `booked`, new tracking token, clears location/timestamps and appends a `booked` event; otherwise appends an event with the existing status and note `"Rider updated to <name>"`.
- Notifies buyer, audits `order.delivery_booked`.
- **Status 201** when created, **200** when updated. **Response:** `{ delivery: PresentDelivery, orderStatus: "out_for_delivery" | ... }`.

### `POST /v1/orders/:id/delivery/location`
Auth: `business` + `order:fulfil`; seller only (`403` `"Only the seller updates delivery location"`). Rate limit 120 / min (`order.delivery.location`). Body (`ProgressBody`): `{ "lat"?: 6–38, "lng"?: 68–98, "status"?: "picked_up|in_transit", "note"?: string ≤200 }`.

- Delivery must exist (`404` `Delivery not found`).
- `lat` and `lng` must be sent together (`422` `"Send both lat and lng, or neither"`); at least one of location or status required (`422` `"Send a location or a delivery status"`).
- Delivery `delivered`/`cancelled` → `409` `"Delivery is closed"`.
- Status cannot go backwards (`DELIVERY_RANK` booked 0, picked_up 1, in_transit 2, delivered/cancelled 3) → `409` `"Delivery is already <status>"`.
- Lat/lng updates `currentLat/Lng`, `lastLocationAt = now`, `locationNote = note`. Status change sets `startedAt` if unset and appends `delivery_event` (`status`, lat, lng, note).
- If status changed, notifies buyer and audits `order.delivery_status`.
- **Response:** `{ delivery: PresentDelivery }`.

### `GET /v1/track/:token`
Public. Rate limit 240 / min (`track.view`). Params `token` (16–80 chars, `^[A-Za-z0-9_-]+$`). Invalid token → `404` `Tracking link not found`.

**Response:**
```json
{
  "delivery": { /* PublicDelivery */ },
  "order": {
    "code": "ORD-...", "status": "out_for_delivery",
    "partDescription": "...", "partNumber": "...|null", "brand": "...|null",
    "quantity": 2, "unit": "piece", "fulfilmentMode": "seller_delivery",
    "expectedAt": "...|null", "deliveredAt": "...|null",
    "sellerName": "...", "buyerName": "..."
  },
  "events": [{ "status": "booked", "lat": null, "lng": null, "note": "...", "createdAt": "..." }],
  "trackingUrl": "https://origin/track/<token>"
}
```

### `POST /v1/track/:token/location`
Public (capability token). Rate limit 120 / min (`track.location`). Body: `ProgressBody` (same as above). Invalid token → `404` `Tracking link not found`. Order cancelled/completed → `409` `"Order is closed"`. Applies `updateDeliveryProgress` (same validations/conflicts). **Response:** `{ ok: true, status, lastLocationAt, distanceRemainingKm }`.

### `GET /track/:token`
Public HTML page (`text/html; charset=utf-8`, `permissions-policy: geolocation=(self)`), no auth, for the rider's mobile browser. Valid tokens render the tracking UI (order/part summary, rider details, live location sharing via browser geolocation posting to `/v1/track/:token/location`, "Mark picked up"/"On the way" buttons, timeline; polls `/v1/track/:token` every 8 s while active). Invalid tokens return **404** HTML (`Tracking link not found`).

---

## 14. Payments (Razorpay, env-gated)

Online payments are enabled only when `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are configured; webhooks additionally require `RAZORPAY_WEBHOOK_SECRET`. Without gateway config every online payment endpoint answers `503 PAYMENT_GATEWAY_DISABLED` `"Online payments are not enabled on this server"`; order offline payment status (`POST /v1/orders/:id/payment`) continues to work. `GET /v1/orders/:id` reports `onlinePaymentsEnabled` so clients can hide online-pay UI.

**Payment presentment (returned by create):**

```json
{
  "id": "paymentId", "orderId": "orderId", "provider": "razorpay",
  "status": "created | paid | failed",
  "amountPaise": 106200, "currency": "INR",
  "providerOrderId": "order_...", "providerPaymentId": "pay_... | null",
  "method": "upi | card | ... | null",
  "checkoutUrl": "https://origin/pay/<payToken>",
  "verifiedAt": "... | null", "paidAt": "... | null", "createdAt": "..."
}
```
(The DB row also stores `payToken` and `failureReason`; they are not included in presentment.)

### `POST /v1/orders/:id/payments`
Auth: `business` + `purchase:pay_order`. Rate limit 20 / 10 min (`order.payment.create`). Buyer initiates or resumes an online payment for an order.

- Order missing → `404` `Order not found`; caller not buyer → `403` `"Only the buyer can pay for an order"`.
- Order `cancelled` → `409` `"Order is cancelled"`; order `paymentStatus = paid` → `409` `"Order is already paid"`.
- Non-INR order → `422` `"Online payments support INR orders only"`; `totalPaise < 100` → `422` `"Order amount is too small for online payment"`.
- Gateway disabled → `503 PAYMENT_GATEWAY_DISABLED`.
- Reuses the newest existing payment attempt with `status = "created"` for the order → **200** with its presentment (same Razorpay order / checkout URL).
- Otherwise creates a Razorpay order (amount = order total, currency, receipt = order code, notes orderId/orderCode), inserts a `payment` row (`provider: razorpay`, unique `providerOrderId`, `status: created`, unique `payToken`), audits `payment.created` → **201** with presentment.

### `POST /v1/payments/razorpay/verify`
Public. Rate limit 60 / min (`payment.verify`). Called by the hosted checkout page (and app) after Razorpay checkout.

**Body:**
```json
{
  "razorpay_order_id": "order_[A-Za-z0-9]+ (≤100)",
  "razorpay_payment_id": "pay_[A-Za-z0-9]+ (≤100)",
  "razorpay_signature": "[a-f0-9]{64}"
}
```
- Gateway disabled → `503 PAYMENT_GATEWAY_DISABLED`.
- Unknown `razorpay_order_id` → `404` `Payment not found`.
- HMAC signature invalid → `422 INVALID_PAYMENT_SIGNATURE` `"Payment signature could not be verified"`.
- On success marks the payment `paid` (`providerPaymentId`, `verifiedAt`, `paidAt`, method) and the order `paymentStatus = paid` transactionally; idempotent on duplicate callbacks. If the order was closed or already paid by another payment, `refundRequired = true` and the seller is notified for review. Notifies seller for newly paid/refund-required and audits `payment.paid`/`payment.refund_required`.

**Response:**
```json
{
  "ok": true, "orderId": "...", "paymentId": "...",
  "paymentStatus": "paid", "orderPaymentStatus": "paid",
  "alreadyProcessed": false, "refundRequired": false
}
```

### `POST /v1/payments/webhook/razorpay`
Public. Rate limit 240 / min (`payment.webhook`). Raw request body parsed as text (`parse: "text"`), verified with HMAC over the raw body using the `x-razorpay-signature` header and `RAZORPAY_WEBHOOK_SECRET`. Webhook not configured → `503 PAYMENT_WEBHOOK_DISABLED` `"Payment webhooks are not enabled on this server"`. Invalid signature → `422` `"Invalid webhook signature"`. Malformed JSON after valid signature → `400 BAD_REQUEST` `"Malformed webhook payload"`.

Event handling:
- **`payment.captured` / `order.paid`:** extracts provider order id (for `payment.captured` from `payload.payment.entity.order_id`; for `order.paid` from `payload.order.entity.id`), optional payment id/method. Missing order id → `422` `"Webhook payload is missing the order id"`. Unknown local payment → `{ ok: true, ignored: true, reason: "unknown_order" }` (logged warning). Amount mismatch (when numeric) → `422` `"Webhook amount does not match the payment"`. Otherwise marks paid idempotently (`markPaymentPaid`), notifies seller if newly paid / refund needed, audits, returns:
  ```json
  { "ok": true, "event": "payment.captured", "orderId": "...", "paymentStatus": "paid", "alreadyProcessed": false }
  ```
- **`payment.failed`:** if `payload.payment.entity.order_id` present, marks payment failed with reason (error_code: error_reason: error_description or `"Payment failed"`), returns `{ ok: true, event: "payment.failed", status: "failed" | "unknown" }`; missing order id → `{ ok: true, ignored: true }`.
- **Other events:** `{ ok: true, ignored: true, event: "<name or unknown>" }`.

### `GET /pay/:token`
Public HTML hosted checkout page (`text/html; charset=utf-8`, `cache-control: no-store`), rate limit 240 / min (`pay.view`), token 16–80 chars `^[A-Za-z0-9_-]+$`. Invalid token → **404** HTML (`Payment link not found`). The page shows order/amount summary, loads Razorpay Checkout (`checkout.js`), and on success POSTs to `/v1/payments/razorpay/verify`; states: paid confirmation, order cancelled, gateway unavailable, or pay button (with previous-failure note if `failed`). Works with `payToken` capability only (no auth).

---

## 15. Messaging (`/v1/threads`)

Buyer ↔ supplier chat scoped to one request (and the resulting order). Requires `business` guard. Thread row: `id`, `requestId`, `orderId`, `buyerOrganizationId`, `sellerOrganizationId`, `lastMessageAt`, `createdAt` (plus internal read tracking in `thread_read`).

### `GET /v1/threads`
Auth: `business` + `message:read`. Lists caller's threads (either side), max 100, ordered `lastMessageAt` desc.

**Response:** array of:
```json
{
  "id": "threadId", "requestId": "...|null", "orderId": "...|null",
  "requestTitle": "...|null",
  "counterpartyId": "orgId | null", "counterpartyName": "...",
  "counterpartyHidden": false, // true: id is null, name is "Buyer/Seller (name hidden)" (§1.8)
  "lastMessageAt": "...",
  "lastMessage": "body of latest message | null" // attachment-only messages show null here
  "unread": 2 // count of messages from the other org newer than caller's last_read_at
}
```

### `POST /v1/threads`
Auth: `business` + `message:send`. Get-or-create the thread for a request. Body `{ "requestId": Id, "quoteId"?: Id, "sellerOrganizationId"?: Id }`.

- Request missing → `404` `Request not found`.
- If caller is the buyer (owns request): pass `quoteId`, the offer to talk about (works for unnamed sellers too). `sellerOrganizationId` is still accepted for named sellers in `request_recipient` for this request, else `403` `"You can only message suppliers this request was sent to"`. A business in private mode gets that same answer, so it can't be used to test who was asked. Neither given → `422` `"quoteId is required"`.
- If caller is a supplier: must pass `supplierCanSee`, else `404` `Request not found`.
- Upserts by `(requestId, sellerOrganizationId)` (unique) and returns the thread row; a hidden counterparty's organization id is `null`.

### `GET /v1/threads/:id/messages`
Auth: `business` + `message:read`. Caller must be buyer or seller on the thread, else `404` `Conversation not found`. Query: `Pagination` (default limit **50**, max 100). Returns keyset page `{ items, nextCursor }` ordered newest-first by id desc (message rows: `id`, `threadId`, `senderUserId`, `senderOrganizationId`, `body`, `mediaId`, `createdAt`; the sender ids are `null` for a hidden counterparty). Side effect: upserts `thread_read` for the caller's org with `lastReadAt = now`.

### `POST /v1/threads/:id/messages`
Auth: `business` + `message:send`. Rate limit 60 / min (`message.send`). Body `{ "body"?: string 1–2000, "mediaId"?: Id }`.

- Neither `body` nor `mediaId` → `422` `"Message is empty"`.
- `mediaId` must be owned by the business with purpose `message_attachment`, else `422` `"Invalid attachment"`.
- Contact-info guard before the deal: if no order exists yet, or its seller is still hidden, and `body` matches an Indian mobile-like number or an email pattern (`/(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|[\w.+-]+@[\w-]+\.[\w.]+/`) → `422` `"Phone numbers and emails are shared automatically once an order is placed. Please keep the chat on Spare Setu until then."`.
- Inserts the message, updates `thread.lastMessageAt = now`, notifies the other organization (`message.new`, body sliced to 120 chars or `📎 Attachment`).

**201 Response:** message row.

---

## 16. Me (`/v1/me`)

### `GET /v1/me`
Auth: `auth`.

**Response:**
```json
{
  "user": { /* Better Auth user row incl. additional fields phone, locale, role, emailVerified, phoneNumberVerified, ... */ },
  "activeBusinessId": "orgId | null",
  "businesses": [{ "id": "orgId", "name": "...", "role": "owner" }],
  "unreadNotifications": 3,
  "legal": { "termsVersion": "2026-12-01", "needsAcceptance": false }
}
```
`needsAcceptance` is true when the user has no accepted `terms_of_service` at the current `TERMS_VERSION`.

### `POST /v1/me/legal/accept`
Auth: `auth`. Body `{ "documents": ["terms_of_service" | "privacy_policy" | "seller_agreement"] }` (min 1). Inserts `legal_acceptance` rows for the current version with IP/user-agent; conflicts ignored. **Response:** `{ ok: true, version: "<TERMS_VERSION>" }`.

### `GET /v1/me/notifications`
Auth: `auth`. Query: `Pagination` (default limit **30**, max 100) + `unread?` (BooleanString; true returns only `readAt is null`). Keyset page (newest first) of notification rows: `id`, `userId`, `organizationId`, `type`, `title`, `body`, `data`, `readAt`, `createdAt`.

### `POST /v1/me/notifications/read`
Auth: `auth`. Body `{ "ids"?: Id[] max 200 }`. Marks the given unread notifications (or all unread when `ids` omitted) as read (`readAt = now`). **Response:** `{ ok: true }`.

### `POST /v1/me/push-tokens`
Auth: `auth`. Rate limit 20 / h (`push.register`). Body `{ "token": "Expo(nent)?PushToken[...]", "platform": "ios|android" }`. Upserts by token (updates owner, platform, `lastSeenAt`). **Response:** `{ ok: true }`.

### `DELETE /v1/me/push-tokens`
Auth: `auth`. Body `{ "token": string ≤200 }`. Deletes the caller's token row. **Response:** `{ ok: true }`.

### `GET /v1/me/dashboard`
Auth: `business` (`business: true`, profile required).

**Response:**
```json
{
  "verificationStatus": "verified",
  "buyer": { "openRequests": 2, "awaitingDecision": 1, "activeOrders": 1 },
  "seller": {
    "newRequests": 3, // unseen, undeclined, open/quoted, unexpired routed recipients
    "activeListings": 10,
    "staleListings": 2, // active listings last confirmed > 30 days ago
    "ordersToConfirm": 1, // seller orders in placed
    "activeOrders": 2, // seller orders not completed/cancelled
    "liveQuotes": 4 // submitted quotes by this org
  },
  "reputation": { "rating": 4.5, "ratingCount": 12, "ordersCompleted": 10 }
}
```
`buyer.activeOrders` counts buyer orders not in `completed`/`cancelled`.

### `POST /v1/me/reports`
Auth: `auth`. Rate limit 10 / h (`report.create`). Body:

```json
{
  "entityType": "business | inventory_item | request | message | quote",
  "entityId": "Id",
  "reason": "fake_business | counterfeit_part | spam | abusive | fraud | other",
  "details": "string ≤2000?"
}
```
**201 Response:** inserted report row (`id`, `reporterUserId`, `entityType`, `entityId`, `reason`, `details`, `status: "open"`, `actionedByUserId`, `actionNote`, `createdAt`).

### `GET /v1/me/export`
Auth: `auth`. Rate limit 3 / day (`me.export`). DPDP data-access export.

**Response:** `{ exportedAt, user, memberships: member[], consents: legal_acceptance[], notifications: notification[] (max 1000) }`.

---

## 17. Admin — Staff Console (`/v1/admin`)

All routes require the `platform` guard (identity-verified session + platform role permission); failures return `403 FORBIDDEN`. Permissions noted per endpoint.

### `GET /v1/admin/verifications`
Permission: `verification:read`. Query: `Pagination` (limit 1–100 default 20; `cursor` is the last seen `businessProfile.organizationId`) + `status?` (`unverified|pending|verified|rejected|suspended`, default `pending`). Ordered by `businessProfile.organizationId` desc.

**Response:** keyset page `{ items, nextCursor }` where each item:
```json
{
  "id": "organizationId", "name": "organization name", "profile": { /* business_profile row */ },
  "riskFlags": ["no_gstin_or_udyam", "pan_shared_with_other_business"], // whichever apply
  "documents": [{
    /* all verification_document columns */
    "mimeType": "application/pdf",
    "viewUrl": "signed URL valid 900s"
  }]
}
```

### `POST /v1/admin/businesses/:id/verification`
Permission: `verification:review`. Params `id` = organization id. Body:

```json
{
  "decision": "approve | reject | suspend | reinstate",
  "note": "string ≤1000?",
  "documents": [{ "id": "Id", "status": "accepted | rejected", "note": "string ≤500?" }] // optional
}
```
- Business profile missing → `404` `Business not found`.
- `approve` only when status is `pending`, else `409` `"Only pending businesses can be approved"`.
- `reinstate` only when status is `suspended`, else `409` `"Only suspended businesses can be reinstated"`.
- `reject`/`suspend` require `note`, else `422` `"A note is required"`.
- In one transaction: updates each listed document (status, reviewerNote, reviewedByUserId, reviewedAt), updates profile (`verificationStatus`: approve/reinstate → `verified`, reject → `rejected`, suspend → `suspended`; `verificationNote = note`; on verified sets `verifiedAt`, `verifiedByUserId`). On `suspend`: all `submitted` quotes of the business become `withdrawn`; all `active` inventory items become `paused`.
- Notifies the business (`verification.result`, with email) and audits `admin.business_<decision>`.
- **Response:** `{ status: "verified" | "rejected" | "suspended" }`.

### `POST /v1/admin/businesses/:id/brands/:brandId/authorisation`
Permission: `verification:review`. Body `{ "verified": boolean }`. Updates `business_brand.authorisationVerified` where org, brand and `isAuthorisedDealer = true`; missing claim → `404` `"Dealer authorisation claim not found"`. Audits `admin.brand_authorisation`. **Response:** updated `business_brand` row (`organizationId`, `brandId`, `isAuthorisedDealer`, `authorisationVerified`).

### `GET /v1/admin/disputes`
Permission: `moderation:read`. Query `status?` (`open|under_review|resolved|rejected`, default `open`). Up to 100, ordered by `dispute.createdAt` asc. **Response:** array of `{ d: <dispute row>, orderCode, totalPaise, buyer: PartySnapshot, seller: PartySnapshot }`.

### `POST /v1/admin/disputes/:id/resolve`
Permission: `moderation:act`. Body `{ "orderOutcome": "completed | cancelled", "upheld": boolean, "resolution": string 1–2000 }`.
- Missing → `404` `Dispute not found`; already `resolved`/`rejected` → `409` `"Dispute already closed"`.
- Runs order transition to `orderOutcome` with side `staff` (note `Dispute resolution: <resolution>`), updates dispute: `status = upheld ? "resolved" : "rejected"`, `resolution`, `resolvedByUserId`, `resolvedAt`; audits `admin.dispute_resolved`.
- **Response:** `{ ok: true }`.

### `GET /v1/admin/reports`
Permission: `moderation:read`. Query `status?` (`open|actioned|dismissed`, default `open`). Up to 100 ordered by `createdAt` asc. **Response:** report rows array.

### `POST /v1/admin/reports/:id`
Permission: `moderation:act`. Body `{ "status": "actioned | dismissed", "note"?: string ≤1000 }`. Updates report `status`, `actionNote`, `actionedByUserId`. Missing → `404` `Report not found`. **Response:** updated report row.

### `POST /v1/admin/categories`
Permission: `catalog:manage`. Body `{ "name": string 1–80, "parentId"?: Id, "hsnHint"?: ^[0-9]{4,8}$, "sortOrder"?: integer }`. Slug is derived from `name`. **201 Response:** inserted `part_category` row.

### `POST /v1/admin/parts/:id/verify`
Permission: `catalog:manage`. Body `{ "verified": boolean }`. **Response:** `{ id, isVerified }`; missing → `404` `Part not found`.

### `POST /v1/admin/brands/:id/verify`
Permission: `catalog:manage`. Body `{ "verified": boolean }`. **Response:** updated `brand` row; missing → `404` `Brand not found`.

### `POST /v1/admin/areas`
Permission: `catalog:manage`. Body:
```json
{
  "name": "string 1–120", "authority": "string 1–40",
  "city": "string 1–80", "district": "string 1–80",
  "state": "string 1–80", "stateCode": "^[0-9]{2}$",
  "centerLat": 21.1, "centerLng": 79.0,
  "radiusKm": 20, // optional 1–100
  "isLive": true // optional
}
```
Slug derived from `name`. **201 Response:** inserted `industrial_area` row.

### `PATCH /v1/admin/areas/:id`
Permission: `catalog:manage`. Body `{ "isLive"?: boolean, "radiusKm"?: number 1–100 }`. Missing → `404` `Area not found`. **Response:** updated `industrial_area` row.

### `GET /v1/admin/audit`
Permission: `audit:read`. Query: `Pagination` (default limit **50**) + optional filters `organizationId`, `actorUserId`, `entityId` (all Id). Keyset page (newest first) of `audit_log` rows: `id`, `actorUserId`, `organizationId`, `action`, `entityType`, `entityId`, `ipAddress`, `userAgent`, `meta`, `createdAt`.

### `GET /v1/admin/metrics`
Permission: `audit:read`. Query `days` (1–365, default 30). Windowed metrics:

```json
{
  "windowDays": 30,
  "businesses": { "total": 0, "verified": 0, "pending": 0, "sellers": 0 }, // sellers = businessType != manufacturer (all-time)
  "requests": { "total": 0, "lineDown": 0, "withQuote": 0, "fulfilled": 0, "expiredUnmet": 0, "fillRate": 0.4 },
  "minutesToFirstQuote": { "p50": 12.5, "p90": 60.0 }, // percentiles, null if no data
  "hoursRequestToPartInHand": { "p50": 20.0 }, // null if no data
  "orders": { "total": 0, "completed": 0, "gmvPaise": 0, "disputed": 0 }
}
```
`businesses` counts are all-time; requests/orders/percentiles are constrained to the window. `fillRate = fulfilled / requests.total` (or `null` when no requests). Request `fulfilled` counts statuses `ordered`/`fulfilled`; GMV sums `totalPaise` for orders in `delivered`/`completed`.

---

## 18. AI (`/v1/ai`)

Server-side Gemini only (API key never reaches the app). If Gemini is not configured or fails, endpoints return `503 AI_UNAVAILABLE` (via `aiUnavailable`). Logs `ai.*` events.

### `POST /v1/ai/request-draft`
Auth: `business` + `request:create`, `allowMissingProfile: true`. Rate limit 20 / h (`ai.request_draft`). Body `{ "imageMediaId"?: Id, "audioMediaId"?: Id }`.

- At least one attachment required → `422` `"Attach a photo or a voice note first"`.
- Media must be owned by the business with purpose `request_image` (image) / `request_audio` (audio), else `422` `"One or more attachments are invalid"`.
- Image allowed MIME (normalized): `image/jpeg`, `image/png`, `image/webp`; max 8 MB.
- Audio allowed MIME (normalized; x-m4a/m4a → audio/mp4, x-wav → audio/wav): `audio/mp4`, `audio/aac`, `audio/mpeg`, `audio/3gpp`, `audio/webm`, `audio/wav`, `audio/ogg`; max 10 MB.
- Wrong type → `422` `"Unsupported file type for AI: <mime>"`; too large → `422` `"Attachment is too large for AI analysis"`.
- Downloads media (private via signed URL), calls Gemini to extract an editable draft, logs `ai.request_draft`.

**Response:**
```json
{
  "draft": {
    "title": "...",
    "rawPartNumber": "6205-2RS | null",
    "brandText": "SKF | null",
    "size": "25x52x15 | null",
    "quantity": 2,
    "urgency": "line_down | urgent | planned",
    "description": "... | null",
    "transcript": "voice note transcript | null",
    "uncertain": ["title", "partNumber", "brand", "size", "quantity", "urgency"],
    "followUpQuestion": "string | null"
  },
  "provider": "gemini"
}
```

### `POST /v1/ai/inventory-parse`
Auth: `business` + `inventory:create` (profile required). Rate limit 40 / h (`ai.inventory_parse`). Body `{ "lines": [{ "text": string ≤300 }] }` (1–200 lines; OCR lines from a stock register/bill). Calls Gemini to turn lines into stock rows; logs `ai.inventory_parse`.

**Response:**
```json
{
  "items": [{
    "title": "...",
    "rawPartNumber": "...", // omitted/undefined if model found none
    "brandText": "...",
    "quantity": 4,
    "unitPricePaise": 12000 // integer paise or null/undefined
  }],
  "provider": "gemini"
}
```

---

## 19. Substitute Finder (`/v1/requests/:id/substitutes`, `/v1/substitutes/explain`)

Rule-based bearing alternatives (deterministic; see `src/lib/bearings.ts` and `docs/substitute-finder.md`). AI never picks substitutes — it only explains a rule-verified alternative. Matching requires exact boundary dimensions (bore, OD, width) and compatible seal families; catalogue cross-references/aliases enrich results; nearby stock comes from Smart Match.

### `GET /v1/requests/:id/substitutes`
Auth: `business` + `request:read`. Rate limit 60 / min (`request.substitutes`). Owner only (`404` `Request not found`).

**Response (`SubstitutesResult`):**
```json
{
  "found": true, // false if no bearing dimensions could be parsed from the request
  "requested": {
    "partNumber": "... | null", "title": "...", "brand": "... | null",
    "designation": "...", "series": "... | null",
    "boreMm": 25, "odMm": 52, "widthMm": 15,
    "seal": "open | ZZ | 2RS", "sealRaw": "... | null",
    "exactInStockNearby": true
  }, // or null when found=false
  "alternatives": [{
    "partNumber": "...", "brand": "... | null", "designation": "...",
    "boreMm": 25, "odMm": 52, "widthMm": 15,
    "seal": "open | ZZ | 2RS", "sealRaw": "... | null",
    "matchType": "catalog_cross_reference | catalog_alias | catalog_dimension | seal_variant | dimension_match",
    "verified": true,
    "comparison": {
      "boreMm": { "requested": 25, "candidate": 25, "matches": true },
      "odMm": { "requested": 52, "candidate": 52, "matches": true },
      "widthMm": { "requested": 15, "candidate": 15, "matches": true },
      "seal": {
        "requested": "ZZ", "candidate": "2RS",
        "requestedLabel": "...", "candidateLabel": "...",
        "requestedRaw": "... | null", "candidateRaw": "... | null",
        "matches": false, "compatible": true, "note": "..."
      }
    },
    "why": ["..."], "warning": "... | null",
    "stockCount": 1,
    "stock": [{
      "itemId": "...", "sellerId": "...", "sellerName": "...", "title": "...",
      "condition": "new", "available": 2, "unitPricePaise": 12000,
      "distanceKm": 4.2, "lastConfirmedAt": "..."
    }]
  }], // max 8, alternatives with nearby stock sorted first
  "disclaimer": "Dimensions are checked against a hand-checked bearing table. A technician must verify the part and approve any substitute before ordering."
}
```

### `POST /v1/substitutes/explain`
Auth: `business` + `request:read`, `allowMissingProfile: true`. Rate limit 30 / h (`substitutes.explain`). Body `{ "requestId": Id, "partNumber": string 1–80 }`.

- Request must belong to caller (`404` `Request not found`).
- Recomputes substitutes; requested `partNumber` must match an existing alternative (normalized) that is verified, else `422` `"That part is not a verified substitute for this request"` with `details: { field: "partNumber" }`.
- Calls Gemini to explain the already-verified comparison; logs `substitutes.explain`. Gemini failure/disabled → `503 AI_UNAVAILABLE`.

**Response:** `{ "explanation": "2–3 short sentences...", "partNumber": "<matched alternative part number>", "provider": "gemini" }`.

---

## 20. Appendix

### 20.1 Per-route rate limits

Global limit: 300 requests / 60 s per IP on everything except `/health` (`x-ratelimit-remaining` response header). Per-route limits are keyed by user id (or IP) + scope and return `429 RATE_LIMITED` with `retry-after`:

| Endpoint / scope | Limit | Window |
| --- | --- | --- |
| `POST /v1/browse/search/image` (`browse.search_image`) | 20 | 10 min |
| `POST /v1/businesses` (`business.create`) | 5 | 1 h |
| `POST /v1/catalog/brands` (`brand.create`) | 20 | 1 h |
| `GET /v1/catalog/parts` (`catalog.search`) | 120 | 1 min |
| `POST /v1/catalog/parts` (`part.create`) | 30 | 1 h |
| `POST /v1/media/upload-auth` (`media.auth`) | 60 | 10 min |
| `POST /v1/media` (`media.register`) | 60 | 10 min |
| `POST /v1/businesses/me/documents` (`kyb.doc`) | 20 | 1 h |
| `POST /v1/inventory` (`inv.create`) | 120 | 10 min |
| `GET /v1/inventory/search` (`inv.search`) | 60 | 1 min |
| `POST /v1/inventory/import` (`inv.import`) | 10 | 1 h |
| `GET /v1/inventory/recommendations` (`inv.recommendations`) | 60 | 1 min |
| `POST /v1/requests` (`request.create`) | 20 | 1 h |
| `GET /v1/requests/nearby` (`request.nearby`) | 30 | 1 min |
| `GET /v1/requests/:id/matches` (`request.matches`) | 30 | 1 min |
| `POST /v1/requests/:id/widen` (`request.widen`) | 10 | 1 h |
| `POST /v1/requests/:id/quotes` (`quote.create`) | 60 | 10 min |
| `POST /v1/quotes/:id/approve-substitute` (`quote.approve_substitute`) | 30 | 10 min |
| `POST /v1/quotes/:id/accept` (`quote.accept`) | 30 | 10 min |
| `POST /v1/orders` (`order.create`) | 30 | 10 min |
| `POST /v1/orders/checkout` (`order.checkout`) | 10 | 10 min |
| `POST /v1/orders/:id/status` (`order.status`) | 30 | 5 min |
| `POST /v1/orders/:id/handover-code` (`order.code`) | 5 | 1 h |
| `POST /v1/orders/:id/reviews` — no route limit (global only) | — | — |
| `POST /v1/orders/:id/disputes` (`dispute.create`) | 5 | 1 h |
| `POST /v1/orders/:id/delivery` (`order.delivery.book`) | 30 | 10 min |
| `POST /v1/orders/:id/delivery/location` (`order.delivery.location`) | 120 | 1 min |
| `GET /v1/track/:token` (`track.view`) | 240 | 1 min |
| `POST /v1/track/:token/location` (`track.location`) | 120 | 1 min |
| `POST /v1/orders/:id/payments` (`order.payment.create`) | 20 | 10 min |
| `POST /v1/payments/razorpay/verify` (`payment.verify`) | 60 | 1 min |
| `POST /v1/payments/webhook/razorpay` (`payment.webhook`) | 240 | 1 min |
| `GET /pay/:token` (`pay.view`) | 240 | 1 min |
| `POST /v1/threads/:id/messages` (`message.send`) | 60 | 1 min |
| `POST /v1/me/push-tokens` (`push.register`) | 20 | 1 h |
| `POST /v1/me/reports` (`report.create`) | 10 | 1 h |
| `GET /v1/me/export` (`me.export`) | 3 | 24 h |
| `POST /v1/ai/request-draft` (`ai.request_draft`) | 20 | 1 h |
| `POST /v1/ai/inventory-parse` (`ai.inventory_parse`) | 40 | 1 h |
| `GET /v1/requests/:id/substitutes` (`request.substitutes`) | 60 | 1 min |
| `POST /v1/substitutes/explain` (`substitutes.explain`) | 30 | 1 h |

Better Auth applies its own database-stored limits under `/api/auth/*` (see §3).

### 20.2 Request body & status-code notes

- Every JSON body is schema-validated by Elysia; unknown extra fields are rejected/stripped per Elysia `t.Object` behavior, invalid types/ranges return `422 VALIDATION` with `details: [{ path, message }]`.
- Malformed JSON returns `400 BAD_REQUEST` `"Malformed request body"`.
- DB unique violations return `409 CONFLICT` `"This record already exists"` with `details: { constraint }`; check/type violations return `422 UNPROCESSABLE` `"Value violates a data rule"` `{ constraint }`; FK violations return `422 UNPROCESSABLE` `"Referenced record does not exist"` `{ constraint }`.
- Unknown routes return `404 NOT_FOUND` `"Route not found"`.
- `404` resource messages follow `"<Resource> not found"` (e.g. `Order not found`, `Request not found`, `Quote not found`, `Listing not found`, `Inventory item not found`, `Delivery not found`, `Payment not found`, `Business not found`, `Part not found`, `Brand not found`, `Area not found`, `Report not found`, `Dispute not found`, `Conversation not found`, `File not found`, `Uploaded file not found`, `Uploaded document not found`, `Invoice file not found`, `Import not found`, `Tracking link not found`).

### 20.3 Notifications, email & SMS side effects

- Notification types include: `request.new`, `request.line_down`, `quote.new`, `quote.rejected`, `order.placed`, `order.status`, `order.payment`, `order.disputed`, `message.new`, `verification.result`. Notifications are persisted per user (fan-out to members holding the relevant permission) and pushed to registered Expo tokens; some trigger email (Brevo; Mailpit in dev via `MAIL_CATCHER_URL`) and SMS (Brevo transactional SMS; line-down alerts, OTPs, order placed).
- Audit log actions include: `business.created`, `business.updated`, `business.verification_submitted`, `kyb.*`/`admin.business_*`, `request.created`, `request.cancelled`, `quote.submitted`, `quote.withdrawn`, `quote.substitute_approved`, `order.placed`, `order.checkout`, `order.<status>`, `order.delivery_booked`, `order.delivery_status`, `dispute.raised`, `admin.dispute_resolved`, `admin.brand_authorisation`, `payment.created`, `payment.paid`, `payment.refund_required`, `inventory.import`, `auth.session_created`, `auth.user_updated`, `org.created`, `org.member_added`, `org.member_removed`, `org.member_role_changed`.
- Background jobs (`src/jobs/sweeper.ts`): request auto-widen waves, quote/request expiry, delivered-order auto-complete after the 48-hour dispute window, and request for quote/order reminders; disable with `DISABLE_JOBS=true`.

### 20.4 Configuration reference (env)

| Variable | Purpose |
| --- | --- |
| `BETTER_AUTH_URL` | Public origin used by Better Auth, tracking links, payment links |
| `TRUSTED_ORIGINS`, `CORS_ORIGINS` | Extra Better Auth trusted origins / browser CORS allow-list (comma-separated) |
| `TRUST_PROXY=true` | Trust first `x-forwarded-for` hop for client IP |
| `REDIS_URL` | Shared rate-limit store; absent/down → in-memory |
| `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT` | Media uploads/signed URLs (else `503 STORAGE_UNAVAILABLE`) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Online payments/webhooks (else `503 PAYMENT_GATEWAY_DISABLED`/`PAYMENT_WEBHOOK_DISABLED`) |
| `GEMINI_API_KEY` (and `GEMINI_MODEL`, etc.) | AI drafting, inventory parse, substitute explain, semantic/photo search |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `BREVO_SMS_SENDER` | Transactional email/SMS |
| `TERMS_VERSION` | Current legal documents version (default `2026-12-01`) |
| `APP_URL` | App deep-link base used in emails/SMS |
| `DISABLE_JOBS=true` | Disable in-process sweepers |

