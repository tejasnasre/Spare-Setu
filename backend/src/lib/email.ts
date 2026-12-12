/**
 * Transactional email via Brevo (https://developers.brevo.com/reference/sendtransacemail).
 * Uses the REST API directly — no SDK needed. Sending is fire-and-forget from the
 * caller's point of view so auth endpoints keep constant timing (anti-enumeration).
 */
import { env } from "../config/env";
import { log } from "./logger";

export type EmailInput = { to: string; toName?: string; subject: string; html: string; text?: string; tags?: string[] };

export async function sendEmail(input: EmailInput): Promise<void> {
  if (env.mailCatcherUrl) return sendToMailpit(input);
  if (!env.brevo.apiKey) {
    log.warn("email.skipped_no_api_key", { to: maskEmail(input.to), subject: input.subject, preview: input.text?.slice(0, 200) });
    return;
  }
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.brevo.apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: env.brevo.senderEmail, name: env.brevo.senderName },
      to: [{ email: input.to, name: input.toName }],
      subject: input.subject,
      htmlContent: input.html,
      textContent: input.text,
      tags: input.tags,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    log.error("email.send_failed", { status: res.status, body: (await res.text()).slice(0, 500), subject: input.subject });
    throw new Error(`Brevo send failed: ${res.status}`);
  }
}

/** Local dev: deliver to Mailpit's send API so emails are viewable at http://localhost:8025. */
async function sendToMailpit(input: EmailInput) {
  const res = await fetch(`${env.mailCatcherUrl.replace(/\/$/, "")}/api/v1/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      From: { Email: env.brevo.senderEmail, Name: env.brevo.senderName },
      To: [{ Email: input.to, Name: input.toName ?? "" }],
      Subject: input.subject,
      HTML: input.html,
      Text: input.text ?? "",
      Tags: input.tags ?? [],
    }),
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) throw new Error(`Mailpit send failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

/** Queue an email without blocking the request. Errors are logged, never thrown. */
export function queueEmail(input: EmailInput) {
  sendEmail(input).catch((e) => log.error("email.queue_error", { err: String(e) }));
}

export function maskEmail(e: string) {
  const [u = "", d = ""] = e.split("@");
  return `${u.slice(0, 2)}***@${d}`;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Simple branded layout. Content passed in must already be escaped. */
export function layout(title: string, bodyHtml: string, cta?: { label: string; url: string }) {
  const button = cta
    ? `<p style="margin:24px 0"><a href="${escapeHtml(cta.url)}" style="background:#FF7A45;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600">${escapeHtml(cta.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#FFF8F2;padding:24px;color:#1F2937">
<div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;padding:28px">
<h2 style="margin-top:0">${escapeHtml(title)}</h2>${bodyHtml}${button}
<hr style="border:none;border-top:1px solid #eee;margin:24px 0"/>
<p style="font-size:12px;color:#6B7280">Spare Setu — find the missing spare part nearby. You got this email because of activity on your account.</p>
</div></body></html>`;
}
