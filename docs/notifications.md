# Notifications and SMS fallback

Every business notification fans out through `notifyOrg()` / `notifyUsers()` in
`backend/src/lib/notify.ts`:

1. an in-app `notification` row for each target member;
2. an Expo push to every registered device token (line-down alerts use the
   high-priority `urgent` Android channel);
3. email when the caller supplies an `email` block (line-down requests, order
   placed, verification results, etc.);
4. **SMS fallback** when the caller supplies an `sms` block and **no target
   member of the organisation has a registered push token** — i.e. the supplier
   has not installed the app yet. The message is sent to the business
   `contactPhone` on file through Brevo transactional SMS (`backend/src/lib/sms.ts`).

```ts
void notifyOrg(orgId, { quote: ["create"] }, {
  type: "request.new",
  title: "New request: …",
  body: "…",
  data: { requestId, code },
  sms: { text: requestAlertSms({ … }), tag: "request_new" },
});
```

Currently SMS-backed notifications:

- New / line-down part request alert waves (`request.new`, `request.line_down`)
  to suppliers — includes a deep link to the incoming request (`/incoming/:id`).
- Order placed to sellers (`order.placed`) — includes a link to the order
  (`/orders/:id`).

## Behaviour

- `notifyOrgSmsFallback()` checks `push_token` for the target users; if at least
  one device is registered it returns immediately (no SMS).
- If there is no push token it looks up `business_profile.contact_phone`; no
  phone on file means no SMS.
- Sends are fire-and-forget (`queueSms`) — failures are logged and never block
  or fail the request/order call.
- In development (`NODE_ENV !== "production"`) `sendSms` only logs a masked
  preview (`sms.dev_preview`) instead of messaging real handsets, matching the
  OTP SMS behaviour. Production requires `BREVO_API_KEY` and uses
  `BREVO_SMS_SENDER` (max 11 alphanumeric characters).
- Phone numbers are masked in all logs.

## Configuration

| Env var | Meaning |
| --- | --- |
| `BREVO_API_KEY` | Brevo API key (required in production) |
| `BREVO_SMS_SENDER` | Transactional SMS sender id, default `SpareSetu` |
| `APP_URL` | Deep-link base used in SMS/email links |

## Tests

`backend/tests/sms.test.ts` covers the SMS copy builders (including title
truncation and deep links) and the fallback decision: sends to the contact phone
when there is no push token, skips when the supplier has the app, and skips when
no phone is on file.
