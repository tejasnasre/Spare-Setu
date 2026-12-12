/**
 * Notification fan-out: in-app row + Expo push (+ email for line-down urgency).
 * Delivery is async so it never slows down the request that triggered it.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { member, notification, pushToken, user } from "../db/schema";
import { roleAllows, type PermissionCheck } from "./permissions";
import { layout, escapeHtml, queueEmail } from "./email";
import { log } from "./logger";

export type NotifyInput = {
  type: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  email?: { subject: string; html?: string; ctaUrl?: string; ctaLabel?: string };
};

/** Notify members of an org who hold a given permission (e.g. everyone who can quote). */
export async function notifyOrg(organizationId: string, perm: PermissionCheck | null, input: NotifyInput) {
  const members = await db
    .select({ userId: member.userId, role: member.role, email: user.email, name: user.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, organizationId));
  const targets = perm ? members.filter((m) => roleAllows(m.role, perm)) : members;
  await notifyUsers(targets, organizationId, input);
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

/** Expo Push API (no key needed for basic sends). Invalid tokens are pruned. */
async function sendPush(userIds: string[], input: NotifyInput) {
  const tokens = await db.select({ token: pushToken.token }).from(pushToken).where(inArray(pushToken.userId, userIds));
  if (!tokens.length) return;
  const messages = tokens.map((t) => ({
    to: t.token,
    title: input.title,
    body: input.body,
    data: { type: input.type, ...input.data },
    sound: "default",
    priority: input.type === "request.line_down" ? "high" : "default",
    channelId: input.type === "request.line_down" ? "urgent" : "default",
  }));
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(chunk),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) continue;
    const body = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
    const dead = (body.data ?? [])
      .map((r, j) => (r.status === "error" && r.details?.error === "DeviceNotRegistered" ? chunk[j]!.to : null))
      .filter((x): x is string => !!x);
    if (dead.length) await db.delete(pushToken).where(inArray(pushToken.token, dead));
  }
}

export async function unreadCount(userId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notification)
    .where(and(eq(notification.userId, userId), sql`${notification.readAt} is null`));
  return r?.n ?? 0;
}
