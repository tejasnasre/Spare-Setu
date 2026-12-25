/**
 * Buyer ↔ supplier chat, scoped to one request (and the order that follows).
 * Personal phone numbers stay hidden until an order exists; chat lets parties
 * clarify ("is it SKF original? C3 clearance?") without leaking contacts.
 *
 * Businesses in private mode can chat too. The other side sees neither a name nor an id until the
 * deal reaches the point where lib/privacy.ts names them.
 */
import { Elysia, t } from "elysia";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { db } from "../db";
import { businessProfile, mediaAsset, message, order, organization, partRequest, quote, requestRecipient, thread, threadRead } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { supplierCanSee } from "./requests";
import { notifyOrg } from "../lib/notify";
import { assertUnnamed, CONTACT_RE, dealState, HIDDEN_NAME } from "../lib/privacy";
import { forbidden, notFound, unprocessable } from "../lib/errors";
import { Id, Pagination, page } from "./_shared";

type ThreadRow = typeof thread.$inferSelect;

async function loadThread(id: string, orgId: string) {
  const [row] = await db
    .select({ th: thread, title: partRequest.title, buyerHidden: partRequest.buyerHidden })
    .from(thread)
    .leftJoin(partRequest, eq(partRequest.id, thread.requestId))
    .where(and(eq(thread.id, id), or(eq(thread.buyerOrganizationId, orgId), eq(thread.sellerOrganizationId, orgId))));
  if (!row) throw notFound("Conversation");
  return { th: row.th, title: row.title, ...(await visibility(row.th, !!row.buyerHidden, orgId)) };
}

/** Which side of this chat is still unnamed to the other, from `orgId`'s point of view. */
async function visibility(th: ThreadRow, buyerHidden: boolean, orgId: string) {
  const deal = th.requestId ? await dealState(th.requestId, th.sellerOrganizationId) : { placed: !!th.orderId, confirmed: !!th.orderId };
  const hidden = { buyer: buyerHidden && !deal.placed, seller: th.sellerHidden && !deal.confirmed };
  const iAmBuyer = th.buyerOrganizationId === orgId;
  return {
    /** I am unnamed to them / they are unnamed to me. */
    meHidden: iAmBuyer ? hidden.buyer : hidden.seller,
    themHidden: iAmBuyer ? hidden.seller : hidden.buyer,
    contactsShared: deal.placed && !hidden.seller,
  };
}

/** The other side's id would let someone recognise them in their next chat, so it goes with the name. */
function presentThread(th: ThreadRow, orgId: string, themHidden: boolean) {
  const { sellerHidden, ...rest } = th;
  if (!themHidden) return rest;
  return th.buyerOrganizationId === orgId ? { ...rest, sellerOrganizationId: null } : { ...rest, buyerOrganizationId: null };
}

export const messagingModule = new Elysia({ prefix: "/v1/threads", tags: ["Messaging"] })
  .use(http)
  .use(context)
  .get(
    "/",
    async ({ biz }) => {
      const iAmBuyer = sql`${thread.buyerOrganizationId} = ${biz.id}`;
      const other = sql<string>`case when ${iAmBuyer} then ${thread.sellerOrganizationId} else ${thread.buyerOrganizationId} end`;
      // Same rule as visibility(), for the whole list in one query.
      const deal = sql`from ${order} where ${order.requestId} = ${thread.requestId} and ${order.sellerOrganizationId} = ${thread.sellerOrganizationId}`;
      const rows = await db
        .select({
          id: thread.id,
          requestId: thread.requestId,
          orderId: thread.orderId,
          requestTitle: partRequest.title,
          counterpartyId: other,
          counterpartyName: sql<string>`(select name from organization where id = ${other})`,
          counterpartyHidden: sql<boolean>`case when ${iAmBuyer}
            then ${thread.sellerHidden} and not exists (select 1 ${deal} and ${order.confirmedAt} is not null)
            else coalesce(${partRequest.buyerHidden}, false) and not exists (select 1 ${deal}) end`,
          iAmBuyer: sql<boolean>`${iAmBuyer}`,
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
      return rows.map(({ iAmBuyer: buying, ...r }) => (r.counterpartyHidden ? { ...r, counterpartyId: null, counterpartyName: HIDDEN_NAME[buying ? "seller" : "buyer"] } : r));
    },
    { business: { can: { message: ["read"] } } },
  )
  /** Get-or-create the thread for a request. Buyer passes the quote it's about (or a named seller); supplier passes nothing. */
  .post(
    "/",
    async ({ body, biz }) => {
      const [req] = await db.select().from(partRequest).where(eq(partRequest.id, body.requestId));
      if (!req) throw notFound("Request");
      let seller: string, sellerHidden: boolean;
      if (req.organizationId === biz.id) {
        if (body.quoteId) {
          const [q] = await db.select().from(quote).where(and(eq(quote.id, body.quoteId), eq(quote.requestId, req.id)));
          if (!q) throw notFound("Quote");
          [seller, sellerHidden] = [q.organizationId, q.sellerHidden];
        } else {
          if (!body.sellerOrganizationId) throw unprocessable("quoteId is required");
          // A business in private mode gets the same answer as one that was never asked. Otherwise a buyer
          // who knows a rival's id could test whether a request reached it, that is, whether it has the part.
          const [r] = await db
            .select({ id: requestRecipient.organizationId })
            .from(requestRecipient)
            .innerJoin(businessProfile, eq(businessProfile.organizationId, requestRecipient.organizationId))
            .where(and(eq(requestRecipient.requestId, req.id), eq(requestRecipient.organizationId, body.sellerOrganizationId), eq(businessProfile.privateMode, false)));
          if (!r) throw forbidden("You can only message suppliers this request was sent to");
          [seller, sellerHidden] = [r.id, false];
        }
      } else {
        if (!(await supplierCanSee(req, biz))) throw notFound("Request");
        [seller, sellerHidden] = [biz.id, biz.profile.privateMode];
      }
      const [th] = await db
        .insert(thread)
        .values({ requestId: req.id, buyerOrganizationId: req.organizationId, sellerOrganizationId: seller, sellerHidden })
        .onConflictDoUpdate({ target: [thread.requestId, thread.sellerOrganizationId], set: { sellerHidden: sql`${thread.sellerHidden} or excluded.seller_hidden` } })
        .returning();
      const { themHidden } = await visibility(th!, req.buyerHidden, biz.id);
      return presentThread(th!, biz.id, themHidden);
    },
    { business: { can: { message: ["send"] } }, body: t.Object({ requestId: Id, quoteId: t.Optional(Id), sellerOrganizationId: t.Optional(Id) }) },
  )
  .get(
    "/:id/messages",
    async ({ params, query, biz }) => {
      const { th, themHidden } = await loadThread(params.id, biz.id);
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
      return page(rows.map((m) => (themHidden && m.senderOrganizationId !== biz.id ? { ...m, senderUserId: null, senderOrganizationId: null } : m)), limit);
    },
    { business: { can: { message: ["read"] } }, params: t.Object({ id: Id }), query: Pagination },
  )
  .post(
    "/:id/messages",
    async ({ params, body, biz, user, set }) => {
      const { th, title, meHidden, contactsShared } = await loadThread(params.id, biz.id);
      if (!body.body && !body.mediaId) throw unprocessable("Message is empty");
      if (body.mediaId) {
        const [m] = await db.select({ id: mediaAsset.id, filePath: mediaAsset.filePath }).from(mediaAsset).where(and(eq(mediaAsset.id, body.mediaId), eq(mediaAsset.organizationId, biz.id), eq(mediaAsset.purpose, "message_attachment")));
        if (!m) throw unprocessable("Invalid attachment");
        if (meHidden) assertUnnamed(biz.profile, { mediaId: m.filePath }); // the file name is part of its link
      }
      if (meHidden) assertUnnamed(biz.profile, { body: body.body });
      if (!contactsShared && body.body && CONTACT_RE.test(body.body)) {
        throw unprocessable("Phone numbers and emails are shared automatically once an order is placed. Please keep the chat on Spare Setu until then.");
      }
      const [msg] = await db.insert(message).values({ threadId: th.id, senderUserId: user.id, senderOrganizationId: biz.id, body: body.body, mediaId: body.mediaId }).returning();
      await db.update(thread).set({ lastMessageAt: new Date() }).where(eq(thread.id, th.id));
      const other = th.buyerOrganizationId === biz.id ? th.sellerOrganizationId : th.buyerOrganizationId;
      const [me] = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, biz.id));
      void notifyOrg(other, { message: ["read"] }, { type: "message.new", title: meHidden ? `New message about ${title ?? "your request"}` : (me?.name ?? "New message"), body: body.body?.slice(0, 120) ?? "📎 Attachment", data: { threadId: th.id } });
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
