/**
 * Transactional SMS via Brevo (https://developers.brevo.com/reference/sendtransacsms).
 * Uses the REST API directly — no SDK needed.
 *
 * `sendSms` throws on failure so callers that must know (auth OTP codes) can
 * return an error. `queueSms` is fire-and-forget for best-effort alerts.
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
    log.error("sms.skipped_no_api_key", { to: maskPhone(input.to), tag: input.tag });
    throw new Error("Brevo SMS is not configured");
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

/** Concise supplier alert for a new request / Smart Match wave (keep within two SMS segments). */
export function requestAlertSms(args: {
  code: string;
  title: string;
  quantity: number;
  unit: string;
  urgency: string;
  stockMatch?: boolean;
  requestId: string;
  appUrl: string;
}) {
  const urgent = args.urgency === "line_down";
  const title = args.title.length > 60 ? `${args.title.slice(0, 57)}...` : args.title;
  const base = args.appUrl.replace(/\/$/, "");
  return `${urgent ? "LINE DOWN" : "Spare Setu"}: ${args.quantity} ${args.unit} ${title}${args.stockMatch ? " (matches your stock)" : ""}. Quote now: ${base}/incoming/${args.requestId}`;
}

/** Concise seller alert when a buyer places an order. */
export function orderPlacedSms(args: { code: string; quantity: number; description: string; orderId: string; appUrl: string }) {
  const description = args.description.length > 48 ? `${args.description.slice(0, 45)}...` : args.description;
  const base = args.appUrl.replace(/\/$/, "");
  return `Spare Setu order ${args.code}: ${args.quantity} x ${description}. Confirm now: ${base}/orders/${args.orderId}`;
}
