# Auth & roles (Better Auth)

- Config: `backend/src/lib/auth.ts`. Routes: `/api/auth/*`, mounted once in `backend/src/plugins/context.ts` (`authRoutes`), which injects the server-derived client IP header Better Auth's rate limiter uses.
- Storage: Neon Postgres through Drizzle (`backend/src/db/schema/auth.ts` is generated: `bun run auth:generate`).
- **App sign-in: email OTP.** The mobile app sends `POST /api/auth/email-otp/send-verification-otp` (`{ email, type: "sign-in" }`), gets a 6-digit code by email (10 min expiry), then calls `POST /api/auth/sign-in/email-otp` (`{ email, otp, name? }`). A code for a new email creates the account automatically; `name` is only used on first creation (onboarding also patches it with `updateUser`). Verifying the code marks the email verified. Dev uses `MAILPIT_URL`; staging/prod sends via Brevo (`queueEmail`).
- **Email + password** is kept for backward compatibility and existing tests: min 10 chars, **email verification required**. Password reset links last 30 min and revoke other sessions.
- Sessions: 30 days, refreshed daily, signed cookie cache for 5 min. **Role changes take up to 5 min to apply** to existing sessions.
- Rate limits are DB-backed: sign-in 5/min, sign-up 5/10 min, reset 3/10 min, verification email 3/5 min, email-OTP send 5/10 min, email-OTP verify 10/min.
- Plugins:
  - `emailOTP`: 6-digit codes (`expiresIn` 10 min), emails sent through `queueEmail`/`layout` in `backend/src/lib/email.ts`; every OTP email carries `auth`, `otp` and the OTP `type` tags.
  - `organization`: every business is an organization. Custom roles: `owner, admin, procurement, maintenance, store_keeper, sales, viewer` (`backend/src/lib/permissions.ts`). Only email-verified users can create one. Invites expire after 7 days and are emailed through Brevo.
  - `admin`: platform roles `user, verifier, admin`. Promote with `bun run make-admin <email> [admin|verifier]`.
  - `expo`: trusted origin `sparesetu://` (matches `app/app.json` scheme).
- Route guards (`backend/src/plugins/context.ts`): `{ auth: true }`, `{ business: { can: {...}, verified? } }`, `{ platform: {...} }`. The acting business comes from the `X-Organization-Id` header or the session's active organization, and membership is re-checked every call.

## App client
- `app/src/lib/auth-client.ts`: `createAuthClient` + `expoClient` (scheme `sparesetu`, SecureStore, **`cookiePrefix: "sparesetu"` — must match the backend `advanced.cookiePrefix`, or sign-in succeeds but the session is silently dropped**) + `organizationClient()` + `emailOTPClient()` + `adminClient()`. `emailOTPClient()` registers the atom listener on `/sign-in/email-otp` so the session updates after OTP verify.
- Backend URL: `EXPO_PUBLIC_API_URL` in `app/.env`. On a device use the LAN IP.
- Send `X-Organization-Id` on `/v1/*` calls (or call `authClient.organization.setActive`).
- `app/src/lib/api.ts` sends the stored session cookie itself with `credentials: "omit"`, so the native iOS/Android cookie jar never overrides it.
