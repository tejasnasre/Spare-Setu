/**
 * Auth + RBAC macros for routes.
 *
 *   { auth: true }                                        -> signed-in user
 *   { business: { can: { inventory: ["create"] } } }      -> acting as a business, with permission
 *   { business: { can: {...}, verified: true } }          -> business must also be KYB-verified
 *   { platform: { verification: ["review"] } }            -> Spare Setu staff permission
 *
 * The acting business comes from the `x-organization-id` header, falling back to the
 * session's active organization. Membership is always re-checked server-side.
 */
import { Elysia } from "elysia";
import { and, eq } from "drizzle-orm";
import { auth } from "../lib/auth";
import { http } from "./http";
import { db } from "../db";
import { member, businessProfile } from "../db/schema";
import { AppError, forbidden, unauthorized } from "../lib/errors";
import { isVerifiedIdentity } from "../lib/identity";
import { platformRoleAllows, roleAllows, type PermissionCheck, type PlatformPermissionCheck } from "../lib/permissions";

export type BusinessGuard = {
  can?: PermissionCheck;
  /** Require verification_status = verified (sellers, money-committing actions). */
  verified?: boolean;
  /** Allow acting before the business profile exists (e.g. creating it). */
  allowMissingProfile?: boolean;
};

async function requireSession(headers: Headers) {
  const s = await auth.api.getSession({ headers });
  if (!s) throw unauthorized();
  if (!isVerifiedIdentity(s.user)) throw new AppError(403, "EMAIL_NOT_VERIFIED", "Verify your email or mobile number to continue");
  return s;
}

export type BusinessCtx = {
  id: string;
  role: string;
  memberId: string;
  profile: typeof businessProfile.$inferSelect;
};

/** Header we set ourselves from the socket / trusted proxy; any client-sent value is overwritten. */
export const CLIENT_IP_HEADER = "x-sparesetu-client-ip";

/** Better Auth endpoints. Mounted once at the root (index.ts) — not inside prefixed modules. */
export const authRoutes = new Elysia({ name: "auth-routes" })
  .use(http)
  // Better Auth only sees a Request, so hand it the real client IP for its rate limiter.
  .all(
    "/api/auth/*",
    ({ request, ip }) => {
      const headers = new Headers(request.headers);
      headers.set(CLIENT_IP_HEADER, ip);
      return auth.handler(new Request(request, { headers }));
    },
    { parse: "none" },
  );

export const context = new Elysia({ name: "context" })
  .macro({
    auth: {
      async resolve({ request: { headers } }) {
        const s = await requireSession(headers);
        return { user: s.user, session: s.session };
      },
    },
    business: (g: BusinessGuard | true) => ({
      async resolve({ request: { headers } }) {
        const guard: BusinessGuard = g === true ? {} : g;
        const s = await requireSession(headers);
        const orgId = headers.get("x-organization-id") ?? s.session.activeOrganizationId;
        if (!orgId) throw new AppError(400, "NO_ACTIVE_BUSINESS", "Select a business first");

        const [row] = await db
          .select({ memberId: member.id, role: member.role, profile: businessProfile })
          .from(member)
          .leftJoin(businessProfile, eq(businessProfile.organizationId, member.organizationId))
          .where(and(eq(member.organizationId, orgId), eq(member.userId, s.user.id)))
          .limit(1);

        if (!row) throw forbidden("You are not a member of this business");
        if (guard.can && !roleAllows(row.role, guard.can)) throw forbidden(`Your role (${row.role}) can't do this`);
        if (!row.profile && !guard.allowMissingProfile) {
          throw new AppError(412, "PROFILE_INCOMPLETE", "Complete your business profile first");
        }
        if (row.profile?.verificationStatus === "suspended") throw new AppError(403, "BUSINESS_SUSPENDED", "This business is suspended");
        if (guard.verified && row.profile?.verificationStatus !== "verified") {
          throw new AppError(403, "BUSINESS_NOT_VERIFIED", "Your business must be verified to do this");
        }
        const biz = { id: orgId, role: row.role, memberId: row.memberId, profile: row.profile! } satisfies BusinessCtx;
        return { user: s.user, session: s.session, biz };
      },
    }),
    platform: (perm: PlatformPermissionCheck) => ({
      async resolve({ request: { headers } }) {
        const s = await requireSession(headers);
        if (!platformRoleAllows((s.user as { role?: string }).role, perm)) throw forbidden();
        return { user: s.user, session: s.session };
      },
    }),
  });
