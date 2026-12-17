/**
 * Phone-OTP accounts get a reserved placeholder email (Better Auth requires a
 * unique email on `user`), so screens should show their mobile number instead.
 */
export const PHONE_PLACEHOLDER_EMAIL_DOMAIN = "phone.sparesetu.in";

export type SignInUser = {
  email?: string | null;
  phone?: string | null;
  phoneNumber?: string | null;
};

export function isPlaceholderEmail(email?: string | null) {
  return !!email && email.toLowerCase().endsWith(`@${PHONE_PLACEHOLDER_EMAIL_DOMAIN}`);
}

/** Real email for profile/business forms; empty for phone-only accounts. */
export function realEmail(email?: string | null) {
  return isPlaceholderEmail(email) ? "" : (email ?? "");
}

/** What to show as this account's sign-in handle: real email or verified mobile. */
export function signInContact(user: SignInUser | null | undefined) {
  if (!user) return "";
  if (!isPlaceholderEmail(user.email)) return user.email ?? user.phoneNumber ?? user.phone ?? "";
  return user.phoneNumber ?? user.phone ?? "";
}

/** 10-digit national part of an Indian mobile, for prefilling phone inputs. */
export function nationalMobile(raw?: string | null) {
  let digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : "";
}

/** 10-digit national mobile for the signed-in user, whether verified by phone or profile. */
export function userMobile(user: SignInUser | null | undefined) {
  return nationalMobile(user?.phoneNumber ?? user?.phone);
}
