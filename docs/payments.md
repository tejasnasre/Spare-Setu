# Online payments (env-gated Razorpay gateway)

Buyers can pay for an order online through Razorpay (UPI, cards, net banking)
when the server has Razorpay keys configured. Without keys the feature is
disabled cleanly: the API keeps the existing offline payment status flow and
answers online-payment calls with `503 PAYMENT_GATEWAY_DISABLED`.

## Configuration

| Env var | Meaning |
| --- | --- |
| `RAZORPAY_KEY_ID` | Razorpay Key ID. Online payments are enabled only when both Key ID and Key Secret are set. |
| `RAZORPAY_KEY_SECRET` | Razorpay Key Secret — used for Basic auth to the Razorpay API and to verify checkout signatures. |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook secret from the Razorpay dashboard. Webhooks stay disabled (`503 PAYMENT_WEBHOOK_DISABLED`) until this is set too. |
| `RAZORPAY_API_BASE_URL` | Optional override, defaults to `https://api.razorpay.com`. Used by tests with a local mock provider. |
| `PAYMENT_TIMEOUT_MS` | Optional Razorpay API timeout, defaults to `15000`. |

Secrets live only in backend env (`.env` / `.env.prod`) and are never logged,
returned to clients, or included in the app bundle.

## Data model

Migration `0011_marvelous_stick.sql` adds:

- `payment_record_status` enum: `created`, `paid`, `failed`.
- `payment` — one row per online payment attempt: `order_id`, `provider`
  (`razorpay`), unique `provider_order_id`, `provider_payment_id`, `status`,
  `amount_paise`, `currency`, unique `pay_token` (128-bit URL-safe capability
  token for the hosted checkout page), `method`, `failure_reason`,
  `verified_at`, `paid_at`, timestamps. Amount must be ≥ ₹1 (100 paise).

Offline payments (cash/UPI on delivery, credit terms) continue to be recorded on
the order by the seller via `POST /v1/orders/:id/payment` (unchanged).

## Flow

1. The buyer opens an order in the app. `GET /v1/orders/:id` includes
   `onlinePaymentsEnabled`. If enabled and the order is unpaid and not cancelled,
   the app shows **Pay ₹… online**.
2. The app calls `POST /v1/orders/:id/payments`. The backend checks the buyer
   side, order state and role permission (`purchase:pay_order`), reuses an existing
   `created` attempt if one is open, otherwise creates a Razorpay order
   server-to-server and stores a `payment` row. The response exposes
   `checkoutUrl = ${BETTER_AUTH_URL}/pay/:token` (never the raw token field).
3. The app opens `checkoutUrl` in the phone browser. The hosted `/pay/:token` page
   shows the order summary and a Razorpay Checkout button (loaded from
   `checkout.razorpay.com`). The page is public only through the unguessable
   token; it has `cache-control: no-store` and refuses payment for cancelled
   orders.
4. After checkout, two independent confirmation paths can mark the payment paid:
   - **Checkout callback** — the page posts the Razorpay response to
     `POST /v1/payments/razorpay/verify`. The backend verifies
     `HMAC-SHA256(order_id + "|" + payment_id, RAZORPAY_KEY_SECRET)` against
     `razorpay_signature` before marking anything paid.
   - **Webhook** — configure
     `https://<api-origin>/v1/payments/webhook/razorpay` in Razorpay with events
     `payment.captured`, `order.paid` and `payment.failed`. The backend verifies
     `x-razorpay-signature` = `HMAC-SHA256(raw body, RAZORPAY_WEBHOOK_SECRET)`.
     Raw body parsing is enabled on that route only.
5. A verified capture locks the payment and order rows in one transaction, marks
   the payment `paid`, sets `order.payment_status = 'paid'` when the order is
   open and unpaid, and appends an order event note
   (`Paid online via razorpay (<payment id>)`). The seller organisation is
   notified; an audit entry is written (`payment.paid` or
   `payment.refund_required`).
6. The buyer returns to the app; order detail refetches when the app comes back
   to the foreground, and shows the paid status.

## Idempotency and edge cases

- Repeated verify callbacks or webhooks for the same paid payment row return
  `alreadyProcessed: true` and do not duplicate events or notifications.
- A second distinct payment captured for an already-paid order (or any payment
  captured after the order was cancelled) is still recorded as `paid` with
  `refundRequired: true`, an order event note, a seller alert and an audit entry
  so it is visible for manual refund. The order's status is not changed.
- `payment.captured` / `order.paid` webhook amounts are compared with the stored
  `amount_paise`; a mismatch returns `422` and is logged as
  `payments.webhook_amount_mismatch`.
- `payment.failed` marks a non-paid attempt `failed` with the provider reason;
  the next create call starts a fresh Razorpay order rather than reusing the
  failed attempt.
- Unknown provider order ids in webhooks are acknowledged (`ignored: true`) so
  Razorpay does not retry forever; malformed payloads are rejected (`400`).
- Online payments are INR-only and require order total ≥ 100 paise.
- Failures talking to Razorpay (network, auth, bad payload) map to
  `502 PAYMENT_GATEWAY_ERROR` without leaking provider credentials.

## API

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /v1/orders/:id/payments` | Business, buyer side, `purchase:pay_order` | Start or resume an online payment attempt. `201` on a new attempt, `200` when reusing an open one. Returns the payment presentation with `checkoutUrl`. |
| `GET /pay/:token` | Public capability URL | Hosted mobile-friendly checkout page. Renders order summary, Razorpay checkout button, or the paid/cancelled/disabled state. `404` HTML for unknown tokens. |
| `POST /v1/payments/razorpay/verify` | Public, signature-verified | Checkout callback body `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`. Marks the order paid on a valid signature; bad signatures return `422 INVALID_PAYMENT_SIGNATURE`. |
| `POST /v1/payments/webhook/razorpay` | Public, HMAC-verified | Razorpay webhook receiver (`payment.captured`, `order.paid`, `payment.failed`). Requires `RAZORPAY_WEBHOOK_SECRET`. |

Rate limits: create payment 20 per 10 min per user, verify 60 per min, hosted
page and webhook 240 per min per IP.

## App UI

`app/src/app/orders/[id].tsx` payment card:

- Shows the existing payment status line and, for buyers when the server reports
  `onlinePaymentsEnabled` and the order is unpaid and not cancelled, a
  **Pay ₹… online** button with a short Razorpay hint.
- Tapping it calls `POST /v1/orders/:id/payments` and opens the returned hosted
  checkout URL in the browser; errors appear inline.
- Returning to the app refetches the order so a verified payment updates the
  screen.
- Copy is translated in English, Hindi and Marathi (`orderDetail.payOnline*`,
  `orderDetail.couldntStartPayment`).

## Tests

- `backend/tests/payments.test.ts` — env gating (API keys + webhook secret),
  Razorpay checkout/webhook signature generation and tamper rejection, mocked
  provider order creation (Basic auth, paise body, error/network/bad-payload
  mapping), presentation hides raw pay token, INR formatting.
- `backend/tests/e2e.test.ts` — against a fresh database with a local mock
  Razorpay API: buyer-only permission, open attempt reuse, hosted page render
  and 404, bad webhook signature rejected, failed webhook then fresh attempt,
  bad checkout signature rejected, valid signature marks order paid and writes
  the event, repeated verify is idempotent, customer paid page, signed capture
  webhook idempotent, amount mismatch rejected.
- Verified with `bun check`, `bun test` (`58 pass / 16 skip / 0 fail`), fresh
  temp-DB e2e (`23 pass / 0 fail`), and app `bun run typecheck` +
  `bun run lint`. Live Razorpay credentials were not available in the build
  environment; the provider is exercised through the local mock.
