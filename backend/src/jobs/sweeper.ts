/**
 * Periodic housekeeping. Guarded by a Postgres advisory lock so that with many
 * API instances only one runs each tick.
 */
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { client, db } from "../db";
import { order, partRequest, quote } from "../db/schema";
import { transition, DISPUTE_WINDOW_H } from "../lib/orders";
import { checkPushReceipts, notifyOrg } from "../lib/notify";
import { log } from "../lib/logger";
import { AUTO_WIDEN_DELAY_MS, MAX_AUTO_WAVES, autoWiden } from "../modules/requests";
import { indexEmbeddings } from "./embeddings";

const LOCK_KEY = 72_731_001;

async function withLock(fn: () => Promise<void>) {
  // Advisory locks are per session, so lock and unlock on one reserved connection.
  const conn = await client.reserve();
  try {
    const [r] = await conn`select pg_try_advisory_lock(${LOCK_KEY}) as ok`;
    if (!r?.ok) return;
    try {
      await fn();
    } finally {
      await conn`select pg_advisory_unlock(${LOCK_KEY})`;
    }
  } finally {
    conn.release();
  }
}

export async function sweep() {
  // 1. Expire requests past their deadline.
  const expired = await db
    .update(partRequest)
    .set({ status: "expired" })
    .where(and(inArray(partRequest.status, ["open", "quoted"]), lt(partRequest.expiresAt, new Date())))
    .returning({ id: partRequest.id, orgId: partRequest.organizationId, title: partRequest.title, quotes: partRequest.quotesCount });
  if (expired.length) {
    await db.update(quote).set({ status: "expired" }).where(and(inArray(quote.requestId, expired.map((e) => e.id)), eq(quote.status, "submitted")));
    for (const e of expired) {
      void notifyOrg(e.orgId, { request: ["read"] }, {
        type: "request.expired",
        title: "Request closed",
        body: e.quotes ? `${e.title}: offers expired without an order.` : `${e.title}: no offers yet. Try a wider radius or allow refurbished parts.`,
        data: { requestId: e.id },
      });
    }
  }
  // 2. Expire stale quotes.
  await db.update(quote).set({ status: "expired" }).where(and(eq(quote.status, "submitted"), lt(quote.validUntil, new Date())));

  // 3. Auto-complete delivered orders after the dispute window.
  const due = await db
    .select({ id: order.id })
    .from(order)
    .where(and(eq(order.status, "delivered"), lt(order.deliveredAt, new Date(Date.now() - DISPUTE_WINDOW_H * 3600_000))))
    .limit(200);
  for (const o of due) {
    await transition({ orderId: o.id, to: "completed", side: "staff", actorUserId: null, actorOrgId: null, note: "Auto-completed after dispute window" }).catch((e) =>
      log.warn("sweep.autocomplete_failed", { orderId: o.id, err: String(e) }),
    );
  }

  // 4. Smart Match auto-widen: still no quote after the urgency-specific wait → alert the next wave.
  const now = Date.now();
  const waiting = await db
    .select()
    .from(partRequest)
    .where(
      and(
        inArray(partRequest.status, ["open", "quoted"]),
        eq(partRequest.quotesCount, 0),
        lt(partRequest.waveCount, MAX_AUTO_WAVES),
        sql`${partRequest.expiresAt} > now()`,
      ),
    )
    .limit(50);
  let widened = 0;
  for (const req of waiting) {
    if (now - new Date(req.lastWaveAt).getTime() < AUTO_WIDEN_DELAY_MS[req.urgency]) continue;
    await autoWiden(req)
      .then((r) => {
        if (r.inserted) widened += 1;
      })
      .catch((e) => log.warn("sweep.auto_widen_failed", { requestId: req.id, err: String(e) }));
  }
  if (expired.length || due.length || widened) {
    log.info("sweep", { expiredRequests: expired.length, autoCompleted: due.length, autoWidened: widened });
  }
}

/** Supplier responsiveness, shown on profiles and used for ranking later. */
export async function recomputeResponseTimes() {
  await db.execute(sql`
    update business_profile bp set median_response_minutes = s.p50
    from (
      select q.organization_id, (percentile_cont(0.5) within group (order by extract(epoch from (q.created_at - rr.notified_at)) / 60))::int as p50
      from quote q join request_recipient rr on rr.request_id = q.request_id and rr.organization_id = q.organization_id
      where q.created_at > now() - interval '90 days'
      group by q.organization_id
    ) s where bp.organization_id = s.organization_id`);
}

export function startJobs() {
  let ticks = 0;
  const tick = () =>
    withLock(async () => {
      await sweep();
      await checkPushReceipts();
      if (ticks++ % 60 === 0) await recomputeResponseTimes();
      await indexEmbeddings(); // never throws; see jobs/embeddings.ts
    }).catch((e) => log.error("jobs.tick_failed", { err: String(e) }));
  const handle = setInterval(tick, 60_000);
  setTimeout(tick, 5_000);
  return () => clearInterval(handle);
}
