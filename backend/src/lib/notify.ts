/**
 * Notification fan-out: in-app row + Expo push (+ email for line-down urgency).
 * Delivery is async so it never slows down the request that triggered it.
 */
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { businessProfile, member, notification, pushReceipt, pushToken, user } from "../db/schema";
import { roleAllows, type PermissionCheck } from "./permissions";
import { layout, escapeHtml, queueEmail } from "./email";
import { isPlaceholderEmail } from "./identity";
import { log } from "./logger";
import { maskPhone, queueSms, type SmsInput } from "./sms";
import { env } from "../config/env";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
/** Expo recommends checking receipts 15 minutes after sending; they are cleared after 24h. */
const RECEIPT_DELAY_MS = 15 * 60_000;
const RECEIPT_MAX_AGE_MS = 24 * 3600_000;
const MAX_SEND_ATTEMPTS = 4;
const DEFAULT_CHANNEL_ID = "default";
const URGENT_CHANNEL_ID = "urgent";

type PushTicket = { status: "ok" | "error"; id?: string; message?: string; details?: { error?: string } };
type PushTicketsResponse = { data?: PushTicket | PushTicket[]; errors?: { code: string; message: string }[] };
type PushReceiptResult = { status: "ok" | "error"; message?: string; details?: { error?: string } };
type PushReceiptsResponse = { data?: Record<string, PushReceiptResult>; errors?: { code: string; message: string }[] };
export type ExpoPushMessage = {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  sound: "default";
  priority: "high" | "default";
  channelId: string;
};

export type NotifyInput = {
  type: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  email?: { subject: string; html?: string; ctaUrl?: string; ctaLabel?: string };
  /** SMS text sent to the business contact phone only when no member of the org has the app (no push token). */
  sms?: { text: string; tag?: string };
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function expoHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    accept: "application/json",
    "accept-encoding": "gzip, deflate",
    "content-type": "application/json",
  };
  if (env.expo.accessToken) headers.authorization = `Bearer ${env.expo.accessToken}`;
  return headers;
}

/** POST to the Expo Push API, retrying network errors, 429 and 5xx with exponential backoff. */
async function expoPost<T>(url: string, body: unknown): Promise<T | null> {
  const payload = JSON.stringify(body);
  for (let attempt = 0; attempt < MAX_SEND_ATTEMPTS; attempt++) {
    let retryAfterMs = 0;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: expoHeaders(),
        body: payload,
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return (await res.json()) as T;
      const text = await res.text().catch(() => "");
      if (res.status !== 429 && res.status < 500) {
        log.warn("push.request_rejected", { url, status: res.status, body: text.slice(0, 500) });
        return null;
      }
      const retryAfter = Number(res.headers.get("retry-after"));
      if (Number.isFinite(retryAfter) && retryAfter > 0) retryAfterMs = Math.min(retryAfter * 1000, 30_000);
      log.warn("push.request_retry", { url, status: res.status, attempt: attempt + 1 });
    } catch (e) {
      log.warn("push.request_failed", { url, attempt: attempt + 1, err: String(e) });
    }
    if (attempt < MAX_SEND_ATTEMPTS - 1) {
      await sleep(retryAfterMs || 1000 * 2 ** attempt + Math.floor(Math.random() * 250));
    }
  }
  log.warn("push.request_gave_up", { url });
  return null;
}

/** Expo push payloads for a batch of device tokens. Line-down notifications use the high-priority `urgent` channel. */
export function buildPushMessages(tokens: string[], input: NotifyInput): ExpoPushMessage[] {
  const urgent = input.type === "request.line_down";
  return tokens.map((token) => ({
    to: token,
    title: input.title,
    body: input.body,
    data: { type: input.type, ...input.data },
    sound: "default",
    priority: urgent ? "high" : "default",
    channelId: urgent ? URGENT_CHANNEL_ID : DEFAULT_CHANNEL_ID,
  }));
}

/**
 * SMS fallback for businesses that have not installed the app: if none of the
 * target users has a registered Expo push token, text the business contact
 * phone on file. Safe to call for every notification — it is a no-op when the
 * org has push tokens, when no phone is on file, or when the caller gave no SMS copy.
 */
export async function notifyOrgSmsFallback(
  organizationId: string,
  userIds: string[],
  sms: { text: string; tag?: string },
  deps: {
    hasPush?: (userIds: string[]) => Promise<boolean>;
    contactPhone?: (organizationId: string) => Promise<string | null>;
    send?: (input: SmsInput) => void;
  } = {},
) {
  const hasPush =
    deps.hasPush ??
    (async (ids: string[]) => {
      if (!ids.length) return false;
      const rows = await db.select({ id: pushToken.id }).from(pushToken).where(inArray(pushToken.userId, ids)).limit(1);
      return rows.length > 0;
    });
  if (await hasPush(userIds)) return false;
  const phone =
    deps.contactPhone ??
    (async (orgId: string) => {
      const [row] = await db
        .select({ phone: businessProfile.contactPhone })
        .from(businessProfile)
        .where(eq(businessProfile.organizationId, orgId));
      return row?.phone ?? null;
    });
  const to = await phone(organizationId);
  if (!to) return false;
  const send = deps.send ?? queueSms;
  send({ to, text: sms.text, tag: sms.tag });
  log.info("sms.fallback_queued", { organizationId, to: maskPhone(to), tag: sms.tag });
  return true;
}

/** Notify members of an org who hold a given permission (e.g. everyone who can quote). */
export async function notifyOrg(organizationId: string, perm: PermissionCheck | null, input: NotifyInput) {
  const members = await db
    .select({ userId: member.userId, role: member.role, email: user.email, name: user.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, organizationId));
  const targets = perm ? members.filter((m) => roleAllows(m.role, perm)) : members;
  await notifyUsers(targets, organizationId, input);
  if (input.sms) {
    void notifyOrgSmsFallback(
      organizationId,
      targets.map((t) => t.userId),
      input.sms,
    ).catch((e) => log.warn("sms.fallback_error", { organizationId, err: String(e) }));
  }
}

export async function notifyUsers(
  targets: { userId: string; email: string; name: string }[],
  organizationId: string | null,
  input: NotifyInput,
) {
  if (!targets.length) return;
  await db.insert(notification).values(
    targets.map((t) => ({ userId: t.userId, organizationId, type: input.type, title: input.title, body: input.body, data: input.data ?? {} })),
  );
  void sendPush(targets.map((t) => t.userId), input).catch((e) => log.warn("push.error", { err: String(e) }));
  if (input.email) {
    for (const t of targets) {
      // Phone-OTP accounts have no real inbox; they still get the in-app + push notification.
      if (isPlaceholderEmail(t.email)) continue;
      queueEmail({
        to: t.email,
        toName: t.name,
        subject: input.email.subject,
        html:
          input.email.html ??
          layout(input.title, `<p>${escapeHtml(input.body)}</p>`, input.email.ctaUrl ? { label: input.email.ctaLabel ?? "Open Spare Setu", url: input.email.ctaUrl } : undefined),
        text: input.body,
        tags: [input.type],
      });
    }
  }
}

/** Send through the Expo Push API. Dead tokens are pruned and ticket ids queued for receipt checks. */
async function sendPush(userIds: string[], input: NotifyInput) {
  const rows = await db.select({ token: pushToken.token }).from(pushToken).where(inArray(pushToken.userId, userIds));
  if (!rows.length) return;
  const messages = buildPushMessages(rows.map((r) => r.token), input);
  const dead = new Set<string>();
  const pending: { ticketId: string; token: string }[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const body = await expoPost<PushTicketsResponse>(EXPO_PUSH_URL, chunk);
    if (!body) continue;
    if (body.errors?.length) log.warn("push.request_errors", { errors: body.errors.slice(0, 3) });
    const tickets = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    tickets.forEach((ticket, index) => {
      const token = chunk[index]?.to;
      if (!token) return;
      if (ticket.status === "ok" && ticket.id) {
        pending.push({ ticketId: ticket.id, token });
        return;
      }
      const err = ticket.details?.error;
      if (err === "DeviceNotRegistered") dead.add(token);
      else log.warn("push.ticket_error", { error: err ?? ticket.message ?? "unknown" });
    });
  }
  if (pending.length) await db.insert(pushReceipt).values(pending).onConflictDoNothing();
  if (dead.size) await db.delete(pushToken).where(inArray(pushToken.token, [...dead]));
}

/**
 * Check receipts for tickets sent at least 15 minutes ago, as Expo requires.
 * Prunes tokens Expo reports as DeviceNotRegistered and logs other delivery errors.
 */
export async function checkPushReceipts(now = new Date()) {
  const dueBefore = new Date(now.getTime() - RECEIPT_DELAY_MS);
  await db.delete(pushReceipt).where(lt(pushReceipt.createdAt, new Date(now.getTime() - RECEIPT_MAX_AGE_MS)));
  const due = await db
    .select({ ticketId: pushReceipt.ticketId, token: pushReceipt.token })
    .from(pushReceipt)
    .where(lt(pushReceipt.createdAt, dueBefore))
    .orderBy(pushReceipt.createdAt)
    .limit(1000);
  if (!due.length) return;
  const body = await expoPost<PushReceiptsResponse>(EXPO_RECEIPTS_URL, { ids: due.map((d) => d.ticketId) });
  if (!body) return; // leave the tickets queued; the next sweep retries
  if (body.errors?.length) log.warn("push.receipts_request_errors", { errors: body.errors.slice(0, 3) });
  if (!body.data) return;
  const receipts = body.data;
  const dead = new Set<string>();
  let ok = 0;
  let missing = 0;
  for (const row of due) {
    const receipt = receipts[row.ticketId];
    if (!receipt) {
      missing++;
      continue;
    }
    if (receipt.status === "ok") {
      ok++;
      continue;
    }
    const err = receipt.details?.error;
    if (err === "DeviceNotRegistered") dead.add(row.token);
    else log.warn("push.receipt_error", { error: err ?? receipt.message ?? "unknown", ticketId: row.ticketId });
  }
  await db.delete(pushReceipt).where(inArray(pushReceipt.ticketId, due.map((d) => d.ticketId)));
  if (dead.size) await db.delete(pushToken).where(inArray(pushToken.token, [...dead]));
  log.info("push.receipts_checked", { checked: due.length, ok, dead: dead.size, missing });
}

export async function unreadCount(userId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notification)
    .where(and(eq(notification.userId, userId), sql`${notification.readAt} is null`));
  return r?.n ?? 0;
}
