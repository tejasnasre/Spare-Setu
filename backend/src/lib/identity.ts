/**
 * Phone-OTP accounts are created without a real email (Better Auth requires a
 * unique non-null email on `user`), so phone sign-ups get a reserved placeholder
 * address and are considered verified through their phone number instead.
 */
export const PHONE_PLACEHOLDER_EMAIL_DOMAIN = "phone.sparesetu.in";

/** E.164 Indian mobile, e.g. +919876543210. */
export const INDIAN_MOBILE_RE = /^\+91[6-9]\d{9}$/;

export function phoneToPlaceholderEmail(phoneNumber: string) {
  return `phone.${phoneNumber.replace(/\D/g, "")}@${PHONE_PLACEHOLDER_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string | null | undefined) {
  return !!email && email.toLowerCase().endsWith(`@${PHONE_PLACEHOLDER_EMAIL_DOMAIN}`);
}

/** Email-OTP accounts verify their email; phone-OTP accounts verify their mobile. */
export function isVerifiedIdentity(user: { emailVerified?: boolean | null; phoneNumberVerified?: boolean | null }) {
  return user.emailVerified === true || user.phoneNumberVerified === true;
}
