/**
 * Buyer ↔ supplier chat, scoped to one request (and the order that follows).
 * Personal phone numbers stay hidden until an order exists; chat lets parties
 * clarify ("is it SKF original? C3 clearance?") without leaking contacts.
 */
import { Elysia, t } from "elysia";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { db } from "../db";
import { mediaAsset, message, organization, partRequest, thread, threadRead } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { supplierCanSee } from "./requests";
import { notifyOrg } from "../lib/notify";
import { forbidden, notFound, unprocessable } from "../lib/errors";
import { Id, Pagination, page } from "./_shared";

// Crude contact-info detector so off-platform deals before an order are discouraged.
const CONTACT_RE = /(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|[\w.+-]+@[\w-]+\.[\w.]+/;

async function loadThread(id: string, orgId: string) {
  const [th] = await db.select().from(thread).where(and(eq(thread.id, id), or(eq(thread.buyerOrganizationId, orgId), eq(thread.sellerOrganizationId, orgId))));
  if (!th) throw notFound("Conversation");
  return th;
}

export const messagingModule = new Elysia({ prefix: "/v1/threads", tags: ["Messaging"] })
  .use(http)
  .use(context)
  .get(
    "/",
    async ({ biz }) => {
      const other = sql<string>`case when ${thread.buyerOrganizationId} = ${biz.id} then ${thread.sellerOrganizationId} else ${thread.buyerOrganizationId} end`;
      return db
        .select({
          id: thread.id,
          requestId: thread.requestId,
          orderId: thread.orderId,
          requestTitle: partRequest.title,
          counterpartyId: other,
          counterpartyName: sql<string>`(select name from organization where id = ${other})`,
          lastMessageAt: thread.lastMessageAt,
          lastMessage: sql<string | null>`(select body from message where thread_id = ${thread.id} order by created_at desc limit 1)`,
          unread: sql<number>`(select count(*)::int from message m where m.thread_id = ${thread.id} and m.sender_organization_id <> ${biz.id}
            and m.created_at > coalesce((select last_read_at from thread_read r where r.thread_id = ${thread.id} and r.organization_id = ${biz.id}), 'epoch'))`,
        })
        .from(thread)
        .leftJoin(partRequest, eq(partRequest.id, thread.requestId))
        .where(or(eq(thread.buyerOrganizationId, biz.id), eq(thread.sellerOrganizationId, biz.id)))
        .orderBy(desc(thread.lastMessageAt))
        .limit(100);
    },
    { business: { can: { message: ["read"] } } },
  )
  /** Get-or-create the thread for a request. Buyer passes sellerOrganizationId; supplier passes nothing. */
  .post(
    "/",
    async ({ body, biz }) => {
      const [req] = await db.select().from(partRequest).where(eq(partRequest.id, body.requestId));
      if (!req) throw notFound("Request");
      let buyer: string, seller: string;
      if (req.organizationId === biz.id) {
        if (!body.sellerOrganizationId) throw unprocessable("sellerOrganizationId is required");
        const [q] = await db.execute(sql`select 1 from request_recipient where request_id = ${req.id} and organization_id = ${body.sellerOrganizationId}`).then((r) => r.rows);
        if (!q) throw forbidden("You can only message suppliers this request was sent to");
        buyer = biz.id;
        seller = body.sellerOrganizationId;
      } else {
        if (!(await supplierCanSee(req, biz))) throw notFound("Request");
        buyer = req.organizationId;
        seller = biz.id;
      }
      const [th] = await db
        .insert(thread)
        .values({ requestId: req.id, buyerOrganizationId: buyer, sellerOrganizationId: seller })
        .onConflictDoUpdate({ target: [thread.requestId, thread.sellerOrganizationId], set: { requestId: req.id } })
        .returning();
      return th;
    },
    { business: { can: { message: ["send"] } }, body: t.Object({ requestId: Id, sellerOrganizationId: t.Optional(Id) }) },
  )
  .get(
    "/:id/messages",
    async ({ params, query, biz }) => {
      const th = await loadThread(params.id, biz.id);
      const limit = query.limit ?? 50;
      const rows = await db
        .select()
        .from(message)
        .where(and(eq(message.threadId, th.id), query.cursor ? lt(message.id, query.cursor) : undefined))
        .orderBy(desc(message.id))
        .limit(limit + 1);
      await db
        .insert(threadRead)
        .values({ threadId: th.id, organizationId: biz.id, lastReadAt: new Date() })
        .onConflictDoUpdate({ target: [threadRead.threadId, threadRead.organizationId], set: { lastReadAt: new Date() } });
      return page(rows, limit);
    },
    { business: { can: { message: ["read"] } }, params: t.Object({ id: Id }), query: Pagination },
  )
  .post(
    "/:id/messages",
    async ({ params, body, biz, user, set }) => {
      const th = await loadThread(params.id, biz.id);
      if (!body.body && !body.mediaId) throw unprocessable("Message is empty");
      if (body.mediaId) {
        const [m] = await db.select({ id: mediaAsset.id }).from(mediaAsset).where(and(eq(mediaAsset.id, body.mediaId), eq(mediaAsset.organizationId, biz.id), eq(mediaAsset.purpose, "message_attachment")));
        if (!m) throw unprocessable("Invalid attachment");
      }
      if (!th.orderId && body.body && CONTACT_RE.test(body.body)) {
        throw unprocessable("Phone numbers and emails are shared automatically once an order is placed. Please keep the chat on Spare Setu until then.");
      }
      const [msg] = await db.insert(message).values({ threadId: th.id, senderUserId: user.id, senderOrganizationId: biz.id, body: body.body, mediaId: body.mediaId }).returning();
      await db.update(thread).set({ lastMessageAt: new Date() }).where(eq(thread.id, th.id));
      const other = th.buyerOrganizationId === biz.id ? th.sellerOrganizationId : th.buyerOrganizationId;
      const [me] = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, biz.id));
      void notifyOrg(other, { message: ["read"] }, { type: "message.new", title: me?.name ?? "New message", body: body.body?.slice(0, 120) ?? "📎 Attachment", data: { threadId: th.id } });
      set.status = 201;
      return msg;
    },
    {
      business: { can: { message: ["send"] } },
      rateLimit: { max: 60, windowSec: 60, scope: "message.send" },
      params: t.Object({ id: Id }),
      body: t.Object({ body: t.Optional(t.String({ minLength: 1, maxLength: 2000 })), mediaId: t.Optional(Id) }),
    },
  );
