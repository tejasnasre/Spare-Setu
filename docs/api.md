# Spare Setu API (v1)

Base: `BETTER_AUTH_URL` (e.g. `http://localhost:3000`). All JSON. Money is **integer paise**. IDs are UUIDv7 strings.
Design rationale: [Solution.md](./Solution.md). Auth and roles: [auth.md](./auth.md).

## Conventions

- **Auth:** Better Auth session (cookie or Expo bearer). The user must be email-verified or mobile-verified, otherwise `403 EMAIL_NOT_VERIFIED`.
- **Acting business:** send `X-Organization-Id: <orgId>`. If missing, the session's active organization is used; if there is none, `400 NO_ACTIVE_BUSINESS`.
- **Errors:** `{ "error": { "code", "message", "details?", "requestId" } }`. Codes: `UNAUTHORIZED` 401, `FORBIDDEN` 403, `BUSINESS_NOT_VERIFIED` 403, `PROFILE_INCOMPLETE` 412, `NOT_FOUND` 404, `CONFLICT` 409, `VALIDATION`/`UNPROCESSABLE` 422, `HANDOVER_LOCKED` 423, `RATE_LIMITED` 429 (with `Retry-After`).
- **Pagination:** `?limit=20&cursor=<id>` returns `{ items, nextCursor }`.

Legend: 🔓 public · 👤 signed in · 🏭 acting as a business (role permission in brackets) · ✅ business must be verified · 🛡 staff

## Auth (Better Auth) — `/api/auth/*`
`POST email-otp/send-verification-otp`, `POST sign-in/email-otp` (app email sign-in / sign-up), `POST phone-number/send-otp`, `POST phone-number/verify` (app Indian-mobile sign-in / sign-up), `POST sign-up/email`, `POST sign-in/email`, `POST sign-out`, `GET get-session`, `POST request-password-reset`, `POST reset-password`, `GET verify-email`, `POST send-verification-email`, `POST delete-user`.
Team: `POST organization/set-active`, `POST organization/invite-member` (roles: owner, admin, procurement, maintenance, store_keeper, sales, viewer), `POST organization/accept-invitation`, `POST organization/update-member-role`, `POST organization/remove-member`.

## Meta and catalog
| | |
|---|---|
| 🔓 `GET /v1/meta/areas` | Industrial areas (`isLive` = launched) |
| 🔓 `GET /v1/meta/categories` | Category tree with HSN hints (cached 5 min) |
| 🔓 `GET /v1/meta/enums` | Display labels for conditions, urgencies, payment terms… |
| 👤 `GET /v1/catalog/brands?q=` · 🏭 `POST /v1/catalog/brands` | Brand lookup / suggest |
| 👤 `GET /v1/catalog/parts?q=&categoryId=&brandId=` | Fuzzy catalog search (PN trigram + aliases + full text) |
| 👤 `GET /v1/catalog/parts/:id` · 🏭 `POST /v1/catalog/parts` | Part detail with aliases / suggest a part (unverified until staff verify) |

## Browse (public, no login) — `/v1/browse/*`
Guests can browse, search, view items and price a cart. Login is required only at checkout, for requests and quotes.

| | |
|---|---|
| 🔓 `GET /categories` | Category tree with `itemCount` (live listings, children included) |
| 🔓 `GET /brands?q=` | Brand lookup |
| 🔓 `GET /suggest?q=` | Autocomplete: `[{ type: category\|brand\|query, id, label, partNumber? }]` |
| 🔓 `GET /trending` | Top search terms from the last 14 days (`string[]`) |
| 🔓 `GET /search?q=&…filters` | Ranked search over live listings: keyword (PN exact/fuzzy, full text, brand) fused with semantic matches on listing text and photos ([search.md](search.md)). Exact part-number hits stay first. |
| 🔓 `POST /search/image` (multipart `image`, JPEG/PNG ≤ 3 MB; query `categoryId`, `lat`, `lng`, `limit` ≤ 50) | Photo of a part → visually similar listings. 20 per 10 min per IP. `503 PHOTO_SEARCH_UNAVAILABLE` when Gemini is down (no fallback: point the user to text search); `422` for other formats. Response has the list shape with `nextCursor: null`. |
| 🔓 `GET /items?…filters` | Listings by category (parent includes children), brand or seller |
| 🔓 `GET /items/:id?lat=&lng=` | Detail: item + media, catalog part, seller, `otherSellers` (same part, cheapest first), `similar` (same category) |
| 🔓 `POST /cart/price { lines: [{ inventoryItemId, quantity }] }` | Re-prices a device-local cart, grouped by seller. Per-line `issue`: `unavailable`, `out_of_stock`, `insufficient_stock`, `below_min_order`, `price_on_request`. GST is an estimate until checkout. |
| 🔓 `GET /featured` | Home: `newArrivals`, `surplusDeals`, `topSellers`, `popularBrands` |

**List filters** (`/search`, `/items`): `categoryId`, `brandId`, `sellerId`, `condition`, `sellerType`, `verifiedOnly`, `pricedOnly`, `priceMinPaise`, `priceMaxPaise`, `lat`+`lng` (adds `distanceKm`), `sort=relevance|newest|price_asc|price_desc|nearest`, `limit` (≤50), `cursor`.
These lists can be sorted by price or distance, so their `cursor` is an **offset** string. Response: `{ items, total, sort, nextCursor, semantic }`. Every listing row has `thumbUrl`. `semantic` is `gemini` when the semantic part was served by Gemini embeddings, or `null` for keyword-only (provider down, no key, or not a text search).

## Businesses (KYB)
| | |
|---|---|
| 👤 `POST /v1/businesses` | Register: creates the organization and profile. GSTIN is checksum-validated and unique, PAN is derived, phone is normalised to E.164. `acceptTerms: true` is required (consent is recorded). |
| 👤 `GET /v1/businesses/mine` | My businesses with role, verification status and `acceptsRequests` (receives routed quote requests) |
| 🏭 `GET /v1/businesses/me` | Full private profile, role, permissions, categories, brands, documents |
| 🏭 `PATCH /v1/businesses/me` [business:update] | Partial update. Optional text fields (`tradeName`, `addressLine2`, `landmark`, `website`, `description`) accept `null` to clear them. Organization display name follows `tradeName`, falling back to `legalName`. Changing legal fields on a verified business sends it back to `pending`. |
| 🏭 `PUT /v1/businesses/me/categories` · `PUT /me/brands` | What we deal in (drives request routing) |
| 🏭 `POST /v1/businesses/me/documents` [business:submit_verification] | Attach an uploaded `verification_doc` |
| 🏭 `POST /v1/businesses/me/verification` | Submit for review. Needs GST cert, or Udyam cert, or PAN + shop/factory licence. |
| 🏭 `GET /v1/businesses/:id` | Public profile (masked GSTIN, no PAN, phone or email) |
| 🏭 `GET /v1/businesses/me/members` · 🔓 `GET /v1/businesses/roles` | Team / role definitions |

## Media (ImageKit)
1. 🏭 `POST /v1/media/upload-auth { purpose }` returns `{ token, expire, signature, publicKey, urlEndpoint, folder, maxBytes, allowedMimeTypes, isPrivateFile }`
2. Upload to ImageKit into `folder` (set `isPrivateFile` as returned).
3. 🏭 `POST /v1/media { fileId, purpose }` verifies folder, type and size, then returns a `media_asset`.
4. 👤 `GET /v1/media/:id/url` returns a URL. Private files get a signed URL (10 min), only for the owner business, the order counterparty, or staff.

Purposes: `part_image`, `request_image`, `request_audio`*, `verification_doc`*, `business_logo`, `avatar`, `invoice`*, `import_file`*, `message_attachment`*, `dispute_evidence`* (* = private). Request attachments accept `request_image` and at most one `request_audio`; private attachments come back signed in request views.

## Inventory (seller)
| | |
|---|---|
| 🏭 `GET /v1/inventory?q=&status=&stale=true` [inventory:read] | My stock |
| 🏭 `POST /v1/inventory` [inventory:create] | Only `title` + `quantity` required. `rawPartNumber`, `brandText`, `unitPricePaise` (null = price on request), `gstRatePercent`, `partId`, `mediaIds`… are optional. |
| 🏭 `PATCH /v1/inventory/:id` · `DELETE` | Quantity can't go below the reserved amount. Items with orders are archived, not deleted. |
| 🏭 `POST /v1/inventory/confirm { ids? }` | "Still in stock": refreshes freshness |
| 🏭 `POST /v1/inventory/import { filename, csv }` [inventory:import] | Loose-header CSV (≤20k rows). Up to 300 rows answers synchronously; larger files: poll `GET /v1/inventory/imports/:id` |
| 🏭 `GET /v1/inventory/search?q=&partNumber=&radiusKm=&condition=&quantity=` | Verified stock nearby, ranked by score |

## Requests (buyer ⇄ supplier)
| | |
|---|---|
| 🏭 `POST /v1/requests` [request:create] | Optional `mediaIds` (`request_image` / one `request_audio`). Returns `{ request, inStockNearby[] }` and broadcasts. Unverified buyers get up to 3 open requests. |
| 🏭 `GET /v1/requests?status=` | My requests |
| 🏭 `GET /v1/requests/:id` | Buyer view (with quotes and seller trust) **or** supplier view (no budget, no exact location; marks as seen) |
| 🏭 `GET /v1/requests/:id/matches` | Live stock matches for my request |
| 🏭 `PATCH /v1/requests/:id` · `POST /:id/widen { radiusKm }` · `POST /:id/cancel { reason }` | Edit / re-broadcast wider / cancel |
| 🏭 `GET /v1/requests/incoming` [quote:read] | Supplier inbox: line-down first |
| 🏭 `GET /v1/requests/nearby?radiusKm=&categoryId=` | Open requests near me that weren't routed to me |
| 🏭 `POST /v1/requests/:id/decline { reason }` | "Don't have it" |

## Quotes
| | |
|---|---|
| 🏭✅ `POST /v1/requests/:id/quotes` [quote:create] | `partDescription, condition, quantity, unitPricePaise, fulfilmentMode, etaMinutes` plus optional `inventoryItemId, isEquivalent, gstRatePercent, deliveryFeePaise, warrantyDays, paymentTerms, validForHours`. One live quote per supplier per request. |
| 🏭 `GET /v1/quotes/mine` · `POST /v1/quotes/:id/withdraw` | Supplier |
| 🏭 `POST /v1/quotes/:id/accept { buyerPoNumber?, deliveryAddress? }` [purchase:accept_quote] | Returns `{ order, handoverCode }`. The **code is shown only once**; regenerate if lost. |
| 🏭 `POST /v1/quotes/:id/reject { reason? }` [purchase:reject_quote] | |

## Orders
| | |
|---|---|
| 🏭 `POST /v1/orders { inventoryItemId, quantity, fulfilmentMode }` [purchase:place_order] | Buy a priced listing directly |
| 🏭 `POST /v1/orders/checkout { lines: [{ inventoryItemId, quantity, fulfilmentMode }], buyerPoNumber?, deliveryAddress? }` [purchase:place_order] | Cart checkout: one order per line, each in its own transaction. Returns `{ placed: [{ inventoryItemId, order, handoverCode }], failed: [{ inventoryItemId, error }] }`; 201 if any line was placed, else 422. |
| 🏭 `GET /v1/orders?side=buyer|seller&active=true` · `GET /v1/orders/:id` | Detail includes events, reviews, disputes and the counterparty's snapshot (phone revealed) |
| 🏭 `POST /v1/orders/:id/status { status, note?, handoverCode? }` | Seller: `confirmed`, `ready_for_pickup`, `out_for_delivery`, `delivered` (requires the buyer's code, max 5 tries). Buyer: `completed`. Either side: `cancelled` (reason required). |
| 🏭 `POST /v1/orders/:id/handover-code` [order:receive] | Buyer regenerates the code |
| 🏭 `POST /v1/orders/:id/invoice { mediaId, invoiceNumber }` · `POST /:id/payment { paymentStatus }` | Seller attaches the GST invoice / records offline payment |
| 🏭 `POST /v1/orders/:id/reviews { rating 1–5, … }` | After `completed`, once per side |
| 🏭 `POST /v1/orders/:id/disputes { reason, description, evidenceMediaIds? }` | From `delivered` (within 48 h) or `completed` (≤7 days) |

Lifecycle: `placed → confirmed → ready_for_pickup | out_for_delivery → delivered → completed`, with `cancelled` before delivery and `disputed → completed | cancelled` (staff decides). Delivered orders auto-complete after 48 h.

## Messaging
🏭 `GET /v1/threads` · `POST /v1/threads { requestId, sellerOrganizationId? }` (get-or-create) · `GET /v1/threads/:id/messages` · `POST /v1/threads/:id/messages { body?, mediaId? }`. Phone numbers and emails are rejected until an order exists.

## Me
👤 `GET /v1/me` · `POST /v1/me/legal/accept` · `GET /v1/me/notifications?unread=true` · `POST /v1/me/notifications/read` · `POST|DELETE /v1/me/push-tokens` · `POST /v1/me/reports` · `GET /v1/me/export` (DPDP data access) · 🏭 `GET /v1/me/dashboard`

## Admin (staff) 🛡
`GET /v1/admin/verifications?status=pending` (documents with signed URLs, risk flags) · `POST /v1/admin/businesses/:id/verification { decision: approve|reject|suspend|reinstate, note, documents[] }` · `POST /v1/admin/businesses/:id/brands/:brandId/authorisation` · `GET /v1/admin/disputes` · `POST /v1/admin/disputes/:id/resolve` · `GET /v1/admin/reports` · `POST /v1/admin/reports/:id` · `POST /v1/admin/categories` · `POST /v1/admin/parts/:id/verify` · `POST /v1/admin/brands/:id/verify` · `POST /v1/admin/areas` · `PATCH /v1/admin/areas/:id` · `GET /v1/admin/audit` · `GET /v1/admin/metrics?days=30` (minutes to first quote p50/p90, fill rate, GMV)
