import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, emailOTP, organization, phoneNumber } from "better-auth/plugins";
import { expo } from "@better-auth/expo";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import * as schema from "../db/schema";
import { env } from "../config/env";
import { escapeHtml, layout, queueEmail } from "./email";
import { INDIAN_MOBILE_RE, isVerifiedIdentity, phoneToPlaceholderEmail } from "./identity";
import { sendSms } from "./sms";
import { businessAc, businessRoles, platformAc, platformRoles } from "./permissions";
import { audit } from "./audit";

export const auth = betterAuth({
  appName: "Spare Setu",
  database: drizzleAdapter(db, { provider: "pg", schema }),
  baseURL: env.authUrl,
  secret: env.authSecret,
  trustedOrigins: [
    "sparesetu://", // Expo app scheme (app/app.json)
    ...env.trustedOrigins,
    ...(env.isProd ? [] : ["exp://", "exp://**", "http://localhost:8081"]),
  ],

  user: {
    additionalFields: {
      /** E.164 Indian mobile, e.g. +919876543210. Shown to counterparties only after an order exists. */
      phone: { type: "string", required: false, input: true },
      /** Preferred UI language (en, hi, mr). */
      locale: { type: "string", required: false, defaultValue: "en", input: true },
    },
    deleteUser: { enabled: true },
  },

  emailAndPassword: {
    enabled: true,
    // B2B marketplace: every account must own its email before transacting.
    requireEmailVerification: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 30,
    sendResetPassword: async ({ user, url }) => {
      queueEmail({
        to: user.email,
        toName: user.name,
        subject: "Reset your Spare Setu password",
        html: layout(
          "Reset your password",
          `<p>Hi ${escapeHtml(user.name)}, we received a request to reset your password. This link expires in 30 minutes.</p><p>If this wasn't you, ignore this email — your password stays the same.</p>`,
          { label: "Reset password", url },
        ),
        text: `Reset your Spare Setu password: ${url}`,
        tags: ["auth", "reset-password"],
      });
    },
  },

  emailVerification: {
    // The app verifies a new email with a 6-digit code (emailOTP plugin) right
    // after sign-up, so it sends no verification link. The link email is still
    // available on demand via POST /send-verification-email.
    sendOnSignUp: false,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      queueEmail({
        to: user.email,
        toName: user.name,
        subject: "Verify your email for Spare Setu",
        html: layout(
          "Confirm your email",
          `<p>Hi ${escapeHtml(user.name)}, tap below to verify your email and start finding spare parts nearby.</p>`,
          { label: "Verify email", url },
        ),
        text: `Verify your email: ${url}`,
        tags: ["auth", "verify-email"],
      });
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // mobile: 30 days
    updateAge: 60 * 60 * 24,
    freshAge: 60 * 15, // sensitive actions need a recent sign-in
    cookieCache: { enabled: true, maxAge: 60 * 5, strategy: "compact" },
  },

  rateLimit: {
    enabled: process.env.NODE_ENV !== "test",
    storage: "database", // persists across restarts / multiple instances
    window: 60,
    max: 120,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60 * 10, max: 5 },
      "/request-password-reset": { window: 60 * 10, max: 3 },
      "/send-verification-email": { window: 60 * 5, max: 3 },
      "/email-otp/send-verification-otp": { window: 60 * 10, max: 5 },
      "/sign-in/email-otp": { window: 60, max: 10 },
      "/email-otp/verify-email": { window: 60, max: 10 },
      "/email-otp/request-password-reset": { window: 60 * 10, max: 3 },
      "/email-otp/reset-password": { window: 60, max: 10 },
      "/phone-number/send-otp": { window: 60 * 10, max: 5 },
      "/phone-number/verify": { window: 60, max: 10 },
      "/organization/invite-member": { window: 60, max: 10 },
    },
  },

  advanced: {
    cookiePrefix: "sparesetu",
    useSecureCookies: env.isProd,
    ipAddress: {
      // Set by plugins/context.ts from the socket (or trusted proxy) — never from the client.
      ipAddressHeaders: ["x-sparesetu-client-ip"],
      ipv6Subnet: 64,
    },
    database: { generateId: () => Bun.randomUUIDv7() },
  },

  databaseHooks: {
    session: {
      create: {
        after: async (s) => {
          await audit({ actorUserId: s.userId, action: "auth.session_created", entityType: "session", entityId: s.id, ip: s.ipAddress ?? null, userAgent: s.userAgent ?? null });
        },
      },
    },
    user: {
      update: {
        after: async (u) => {
          await audit({ actorUserId: u.id, action: "auth.user_updated", entityType: "user", entityId: u.id });
        },
      },
    },
  },

  plugins: [
    expo(),
    // App sign-in / sign-up: a 6-digit code emailed to the address. Verifying a
    // code for a new email creates the account automatically (name is optional).
    // The role/security email is verified by possession of the code.
    emailOTP({
      otpLength: 6,
      expiresIn: 60 * 10,
      sendVerificationOTP: async ({ email, otp, type }) => {
        const action =
          type === "sign-in"
            ? "sign in or create your account"
            : type === "forget-password"
              ? "reset your password"
              : "verify your email";
        queueEmail({
          to: email,
          subject: "Your Spare Setu code",
          html: layout(
            "Your Spare Setu code",
            `<p>Use this code to ${action}:</p><p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:16px 0">${otp}</p><p>It expires in 10 minutes. If you didn't request this, you can ignore this email.</p>`,
          ),
          text: `Your Spare Setu code is ${otp}. Use it to ${action}. It expires in 10 minutes.`,
          tags: ["auth", "otp", type],
        });
      },
    }),
    // App sign-in / sign-up with an Indian mobile number. Verifying a code for a
    // new number creates the account with a placeholder email (the user enters
    // their business email during onboarding) and marks the phone verified.
    phoneNumber({
      otpLength: 6,
      expiresIn: 60 * 10,
      allowedAttempts: 3,
      phoneNumberValidator: async (value) => INDIAN_MOBILE_RE.test(value),
      sendOTP: async ({ phoneNumber: to, code }) => {
        // Await delivery: when Brevo rejects the SMS (e.g. SMS credits/plan
        // missing) the endpoint must fail so the app can tell the user instead
        // of advancing to a code screen that will never arrive.
        try {
          await sendSms({
            to,
            text: `Your Spare Setu code is ${code}. Use it to sign in or create your account. It expires in 10 minutes.`,
            tag: "auth-otp",
          });
        } catch {
          throw new APIError("SERVICE_UNAVAILABLE", {
            code: "SMS_SEND_FAILED",
            message: "Couldn't send the SMS code. Try again later or sign in with email.",
          });
        }
      },
      signUpOnVerification: {
        getTempEmail: (value) => phoneToPlaceholderEmail(value),
      },
      callbackOnVerification: async ({ phoneNumber: verifiedPhone, user }) => {
        // Keep the contact `phone` field (shown to counterparties after an order) in sync.
        await db
          .update(schema.user)
          .set({ phone: verifiedPhone })
          .where(and(eq(schema.user.id, user.id), isNull(schema.user.phone)));
      },
    }),
    admin({
      ac: platformAc,
      roles: platformRoles,
      defaultRole: "user",
      adminRoles: ["admin"],
      impersonationSessionDuration: 60 * 30,
    }),
    organization({
      ac: businessAc,
      roles: businessRoles,
      creatorRole: "owner",
      // Only identity-verified users (email or mobile OTP) can register a business.
      allowUserToCreateOrganization: async (user) =>
        isVerifiedIdentity(user as { emailVerified?: boolean | null; phoneNumberVerified?: boolean | null }),
      organizationLimit: 5,
      membershipLimit: 200,
      invitationExpiresIn: 60 * 60 * 24 * 7,
      invitationLimit: 50,
      cancelPendingInvitationsOnReInvite: true,
      requireEmailVerificationOnInvitation: true,
      sendInvitationEmail: async ({ email, organization: org, inviter, invitation, role }) => {
        const url = `${env.appUrl.replace(/\/$/, "")}/invite/${invitation.id}`;
        queueEmail({
          to: email,
          subject: `${inviter.user.name} invited you to ${org.name} on Spare Setu`,
          html: layout(
            `Join ${org.name}`,
            `<p>${escapeHtml(inviter.user.name)} invited you to join <b>${escapeHtml(org.name)}</b> as <b>${escapeHtml(String(role))}</b>. The invitation expires in 7 days.</p>`,
            { label: "Accept invitation", url },
          ),
          text: `Accept invitation: ${url}`,
          tags: ["org", "invite"],
        });
      },
      organizationHooks: {
        afterCreateOrganization: async ({ organization: org, user }) => {
          await audit({ actorUserId: user.id, organizationId: org.id, action: "org.created", entityType: "organization", entityId: org.id });
        },
        afterAddMember: async ({ member, user, organization: org }) => {
          await audit({ actorUserId: user.id, organizationId: org.id, action: "org.member_added", entityType: "member", entityId: member.id, meta: { role: member.role } });
        },
        afterRemoveMember: async ({ member, user, organization: org }) => {
          await audit({ actorUserId: user.id, organizationId: org.id, action: "org.member_removed", entityType: "member", entityId: member.id });
        },
        afterUpdateMemberRole: async ({ member, previousRole, user, organization: org }) => {
          await audit({ actorUserId: user.id, organizationId: org.id, action: "org.member_role_changed", entityType: "member", entityId: member.id, meta: { from: previousRole, to: member.role } });
        },
      },
    }),
  ],
});

export type Auth = typeof auth;
export type AuthUser = typeof auth.$Infer.Session.user;
export type AuthSession = typeof auth.$Infer.Session.session;
