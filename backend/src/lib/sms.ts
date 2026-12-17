/**
 * Transactional SMS via Brevo (https://developers.brevo.com/reference/sendtransacsms).
 * Uses the REST API directly — no SDK needed. Sending is fire-and-forget from the
 * caller's point of view so auth endpoints keep constant timing (anti-enumeration).
 */
import { env } from "../config/env";
import { log } from "./logger";

export type SmsInput = { to: string; text: string; tag?: string };

export async function sendSms(input: SmsInput): Promise<void> {
  // Dev never messages real handsets: print the SMS to the server log so the code
  // can be read while testing on a device. Production sends through Brevo.
  if (!env.isProd) {
    log.info("sms.dev_preview", { to: maskPhone(input.to), tag: input.tag, text: input.text });
    return;
  }
  if (!env.brevo.apiKey) {
    log.warn("sms.skipped_no_api_key", { to: maskPhone(input.to), tag: input.tag });
    return;
  }
  const res = await fetch("https://api.brevo.com/v3/transactionalSMS/sms", {
    method: "POST",
    headers: { "api-key": env.brevo.apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: env.brevo.smsSender,
      recipient: input.to.replace(/^\+/, ""),
      content: input.text,
      type: "transactional",
      tag: input.tag,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    log.error("sms.send_failed", { status: res.status, body: (await res.text()).slice(0, 500), tag: input.tag });
    throw new Error(`Brevo SMS failed: ${res.status}`);
  }
}

/** Queue an SMS without blocking the request. Errors are logged, never thrown. */
export function queueSms(input: SmsInput) {
  sendSms(input).catch((e) => log.error("sms.queue_error", { err: String(e) }));
}

export function maskPhone(p: string) {
  const digits = p.replace(/\D/g, "");
  return digits.length > 4 ? `***${digits.slice(-4)}` : "***";
}
