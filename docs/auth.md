# Auth — sign-in, sign-up & identity

Spare Setu uses **Better Auth** at `/api/auth/*` (full endpoint reference: [`backend/API.md`](../backend/API.md#3-authentication--better-auth-apiauth)). The mobile screen is [`app/src/app/sign-in.tsx`](../app/src/app/sign-in.tsx); the client is [`app/src/lib/auth-client.ts`](../app/src/lib/auth-client.ts); server config is [`backend/src/lib/auth.ts`](../backend/src/lib/auth.ts).

## Methods

The app offers three ways to sign in **or create an account**:

| Method | How it works | New account? |
|---|---|---|
| **Email + password** | Enter email and password (10–128 chars). Sign in, or switch to *Create account* (adds your name). | `signUp.email` creates the user unverified, then a 6-digit code verifies the email and signs in (`emailOtp.verifyEmail`, auto-sign-in). |
| **Email code** | Enter email → 6-digit code (`type: "sign-in"`) → verify with `signIn.emailOtp`. | Verifying a code for an unknown email creates the account. |
| **Mobile code** | Enter a 10-digit Indian mobile (`+91…`) → 6-digit SMS code → `phoneNumber.verify`. | Verifying a code for a new number creates the account with a placeholder email (`@phone.sparesetu.in`) and marks the phone verified. |

Emails/codes expire in 10 minutes; mobile codes allow 3 attempts. The user must be signed in for requests, orders, messages and selling; browsing is public.

### Password recovery

No reset links: **Forgot password?** → email → `emailOtp.requestPasswordReset` → enter the 6-digit code and a new password → `emailOtp.resetPassword`. The password is updated, sessions are revoked, and the app signs in with the new password. Unknown emails get the same response (no account enumeration).

### If SMS can't be sent

The mobile-code OTP call awaits SMS delivery through Brevo. If Brevo rejects the request (for example the SMS add-on/credits aren't active), `POST /phone-number/send-otp` returns `503` with `code: "SMS_SEND_FAILED"`; the app shows a localized error on the phone tab suggesting **Email OTP** or **password** instead (it does not advance to the code step). Non-auth alerts still use fire-and-forget SMS and only log failures.

### Unverified password account

If `signIn.email` returns `EMAIL_NOT_VERIFIED`, the app sends an `email-verification` code and finishes in the OTP step. Verification marks the email verified and signs in (`autoSignInAfterVerification: true`).

## Why no verification link on sign-up

`emailVerification.sendOnSignUp` is `false`. The app verifies new emails with a 6-digit code (it has no web page for the link to land on), so sign-up sends one code email instead of both a link and a code. `POST /send-verification-email` still works if a link is ever needed.

## Identity & guards

- Users sign in with the session cookie managed by `@better-auth/expo` (30-day session, 15-minute fresh age for sensitive actions).
- `isVerifiedIdentity`: `emailVerified === true` **or** `phoneNumberVerified === true`. The REST `auth` guard requires a session plus verified identity; `business` additionally resolves the acting organization (`x-organization-id` or session active org); `platform` checks the staff role.
- Businesses are Better Auth organizations; only identity-verified users can create one (onboarding after first sign-in).
- Phone verification syncs the `phone` user field (shown to counterparties only after an order exists).

## Rate limits (Better Auth, stored in DB)

Default 120/min per IP; `/sign-in/email` 5/min, `/sign-up/email` 5/10 min, `/email-otp/send-verification-otp` 5/10 min, `/sign-in/email-otp` 10/min, `/email-otp/verify-email` 10/min, `/email-otp/request-password-reset` 3/10 min, `/email-otp/reset-password` 10/min, `/phone-number/send-otp` 5/10 min, `/phone-number/verify` 10/min, `/request-password-reset` 3/10 min. Global Redis-backed limits live in `backend/src/lib/rate-limit.ts`.
