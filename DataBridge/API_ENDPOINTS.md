# DataBridge ↔ Spare Setu Backend API Endpoints (For Review)

> **Status:** Draft for review — **no live HTTP calls are wired in DataBridge yet.**
> **Source of truth:** [backend/API.md](../backend/API.md), [backend/src/lib/auth.ts](../backend/src/lib/auth.ts), [backend/src/plugins/context.ts](../backend/src/plugins/context.ts), [backend/src/modules/inventory.ts](../backend/src/modules/inventory.ts), [backend/src/db/schema/domain.ts](../backend/src/db/schema/domain.ts#L336-L383).

---

## 1. Connection & Session Conventions

- **Base URL:** Configurable in DataBridge (`http://localhost:3000` locally, `https://api.sparesetu.in` in production).
- **Content-Type:** `application/json`
- **Authentication Transport:**
  - Better Auth session cookie (`sparesetu.*`) persisted inside a `requests.Session` cookie jar, **or** bearer session token if returned/configured via Better Auth (`Authorization: Bearer <token>`).
  - `/api/auth/*` requests include `Origin: <base_url>` (required by Better Auth's CSRF origin check so state-changing calls like `/api/auth/organization/set-active` and `/api/auth/sign-out` do not fail with `403 Missing or null Origin`).
  - Session lifetime: 30 days (refreshed after 1 day).
- **Acting Shop / Organization Header:**
  - `X-Organization-Id: <organizationId>` sent on every `/v1/*` business-scoped call (fallback on server is `session.activeOrganizationId`).
- **Standard Error Envelope:**
  ```json
  {
    "error": {
      "code": "UNPROCESSABLE",
      "message": "Human readable message",
      "details": {},
      "requestId": "0196f0c1-..."
    }
  }
  ```

---

## 2. Health Check

| Purpose | Method & Path | Auth | Notes |
| --- | --- | --- | --- |
| Verify API & PostgreSQL connectivity before sync | `GET /health` | Public | Excluded from global rate limit. Returns `200` `{ ok, db, dbMs, redis, rateLimitStore }` or `503` if DB is down. |

---

## 3. Shop Authentication (`/api/auth/*`)

Better Auth is mounted at `/api/auth/*`. Every account must have `emailVerified === true` or `phoneNumberVerified === true` to pass the backend's `auth` guard (`403 EMAIL_NOT_VERIFIED` otherwise).

### 3.1 Phone OTP (Primary — Indian Mobile)

| Step | Method & Path | Request Body | Rate Limit | Notes |
| --- | --- | --- | --- | --- |
| Send 6-digit SMS OTP | `POST /api/auth/phone-number/send-otp` | `{ "phoneNumber": "+919876543210" }` | 5 / 10 min | Validated against `INDIAN_MOBILE_RE`; 10 min expiry. |
| Verify OTP & sign in | `POST /api/auth/phone-number/verify` | `{ "phoneNumber": "+919876543210", "code": "123456" }` | 10 / min | Max 3 attempts. Sets `sparesetu.*` session cookie / returns session user. |

### 3.2 Email OTP

| Step | Method & Path | Request Body | Rate Limit | Notes |
| --- | --- | --- | --- | --- |
| Send 6-digit email OTP | `POST /api/auth/email-otp/send-verification-otp` | `{ "email": "owner@shop.in", "type": "sign-in" }` | 5 / 10 min | 10 min expiry; delivered via Brevo (Mailpit in local dev). |
| Verify OTP & sign in | `POST /api/auth/sign-in/email-otp` | `{ "email": "owner@shop.in", "otp": "123456" }` | 10 / min | Sets session cookie / returns session user. |

### 3.3 Email + Password

| Step | Method & Path | Request Body | Rate Limit | Notes |
| --- | --- | --- | --- | --- |
| Sign in with password | `POST /api/auth/sign-in/email` | `{ "email": "owner@shop.in", "password": "..." }` | 5 / min | Requires verified email (`403` if unverified); password min 10 chars. |

### 3.4 Session Lifecycle

| Purpose | Method & Path | Auth | Notes |
| --- | --- | --- | --- |
| Check active session | `GET /api/auth/get-session` | Session cookie/token | Returns `{ user, session }` or `null`. |
| Sign out | `POST /api/auth/sign-out` | Session cookie/token | Invalidates current session on server & clears local token. |

---

## 4. Shop / Business Resolution & Permissions

After login, DataBridge must resolve which shop (`organizationId`) the user is syncing and verify their role has `inventory` write permissions.

| Purpose | Method & Path | Auth | Request / Response |
| --- | --- | --- | --- |
| List user profile, active org & memberships | `GET /v1/me` | `auth` | Returns `{ user, activeBusinessId, businesses: [{ id, name, role }], unreadNotifications, legal }`. |
| List user's businesses with KYB status | `GET /v1/businesses/mine` | `auth` | Returns `[{ id, name, logo, role, verificationStatus, profileComplete, acceptsRequests }]`. Used by Shop Picker. |
| Set active organization on session | `POST /api/auth/organization/set-active` | `auth` | Body `{ "organizationId": "<id>" }`. Also pass `X-Organization-Id` header on `/v1/inventory/*`. |
| Fetch active business profile & exact permissions | `GET /v1/businesses/me` | `business` | Returns `{ profile, role, permissions, categories, brands, documents }`. Fails with `412 PROFILE_INCOMPLETE` if KYB profile isn't completed yet. |

### Role Permission Check

| Role | `inventory:read` | `inventory:create` | `inventory:update` | `inventory:import` | `inventory:delete` |
| --- | :---: | :---: | :---: | :---: | :---: |
| `owner` / `admin` | Yes | Yes | Yes | Yes | Yes |
| `store_keeper` | Yes | Yes | Yes | Yes | Yes |
| `sales` | Yes | Yes | Yes | No | No |
| `procurement` / `maintenance` / `viewer` | Yes | No | No | No | No |

> **Important:** `sales` can use diff-based `POST /v1/inventory` + `PATCH /v1/inventory/:id` + `POST /v1/inventory/confirm`, whereas `POST /v1/inventory/import` requires `owner`, `admin`, or `store_keeper`.

---

## 5. Inventory Sync Endpoints (`/v1/inventory`)

All routes require the `business` guard (completed profile, not suspended) + `X-Organization-Id`.

| Purpose | Method & Path | Permission | Rate Limit | Request / Response Summary |
| --- | --- | --- | --- | --- |
| Pull shop's current cloud inventory (paginated) | `GET /v1/inventory?limit=100&cursor=...` | `inventory:read` | Global 300/min | Keyset pagination `{ items, nextCursor }`. Excludes `archived` by default. Used to match Excel rows against existing cloud items and populate `remote_item_id`. |
| Create a new part listing | `POST /v1/inventory` | `inventory:create` | 120 / 10 min | Body: `ItemFields` (`title`, `quantity`, optional `rawPartNumber`, `brandText`, `description`, `condition`, `unit`, `unitPricePaise`, `gstRatePercent`, `hsnCode`, `storeLocation`, `status`, `source`). Returns `201` with created item (`id` saved as `remote_item_id` in local SQLite). |
| Update an existing part listing | `PATCH /v1/inventory/:id` | `inventory:update` | Global 300/min | Body: partial `ItemFields`. Recomputes `normalizedPartNumber`, sets `lastConfirmedAt = now`. Fails `422` if `quantity < reservedQuantity`. |
| Batch-confirm unchanged active stock | `POST /v1/inventory/confirm` | `inventory:update` | Global 300/min | Body `{ "ids": ["..."] }` (max 1,000 IDs per call). Refreshes `lastConfirmedAt = now` without modifying quantities. Returns `{ confirmed }`. |
| *(Optional bulk path)* Import CSV | `POST /v1/inventory/import` | `inventory:import` | 10 / hour | Body `{ "filename": "...", "csv": "..." }` (max 5 MB / 20,000 rows). Returns `202` `import_job`. |
| *(Optional bulk path)* Poll CSV import job | `GET /v1/inventory/imports/:id` | `inventory:import` | Global 300/min | Returns `import_job` (`status`, `createdRows`, `updatedRows`, `failedRows`, `errors[]`). |

> **Safety rule:** DataBridge never calls `DELETE /v1/inventory/:id` automatically when a row disappears from Excel; missing items are only flagged for manual review.

---

## 6. DataBridge ↔ `inventory_item` Field Mapping (`domain.ts:L338-L373`)

| DataBridge Field | Target `inventory_item` Column | Transformation / Notes |
| --- | --- | --- |
| `internal_product_id` (`part-00001`) | *(Stored locally in SQLite)* | Kept in `local_products.internal_product_id` alongside `remote_item_id` (`inventory_item.id`) so synthetic IDs don't pollute `rawPartNumber` search. |
| `product_name` *(Required)* | `title` *(Not null)* | Trimmed string, max 200 chars. |
| `quantity` *(Required)* | `quantity` *(Not null, int ≥ 0)* | Integer `0..1,000,000`. Must be `>= reservedQuantity` on `PATCH`. If `0`, backend sets `status = "out_of_stock"` unless explicitly set. |
| `sku` | `rawPartNumber` | Max 80 chars. Backend derives `normalizedPartNumber` (uppercase alphanumerics). |
| `brand` | `brandText` | Max 80 chars (optional `brandId` resolution in future catalog step). |
| `description` | `description` | Max 2,000 chars. |
| `condition` | `condition` | Enum: `new`, `new_old_stock`, `refurbished`, `used_working`, `for_repair` (default `new`). |
| `unit` | `unit` | Enum: `piece`, `set`, `pair`, `metre`, `kg`, `litre`, `box`, `roll` (default `piece`). |
| `selling_price` | `unitPricePaise` | Converted from INR to integer paise: `round(selling_price * 100)` (or `null` if blank). |
| `gst_rate` | `gstRatePercent` | Allowed values: `0`, `0.25`, `3`, `5`, `12`, `18`, `28` (default `18`). |
| `hsn_code` | `hsnCode` | Regex `^[0-9]{4,8}$` (omitted if invalid/blank). |
| `warehouse` | `storeLocation` | Bin / rack / godown text, max 60 chars. |
| `purchase_price` | *(Local SQLite only)* | Retained in DataBridge SQLite (`local_products`); not exposed in `inventory_item`. |
| `barcode` | *(Local SQLite only)* | Retained in DataBridge SQLite for local product matching; not a column on `inventory_item`. |
| `category` | `categoryId` *(Future lookup)* | Will require mapping category text to `/v1/meta/categories` IDs if needed. |
| *(Constant)* | `source` | Uses `"manual"` on `POST /v1/inventory` (or `"csv_import"` if bulk CSV path is used), as `inventorySource` enum currently supports `"manual" \| "photo" \| "voice" \| "csv_import"`. |
