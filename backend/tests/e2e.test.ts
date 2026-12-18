/**
 * End-to-end marketplace flow against a real Postgres (docker-compose.dev.yml).
 * Skipped unless E2E=1. Run: E2E=1 bun test tests/e2e.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { makeGstin } from "./unit.test";

const enabled = process.env.E2E === "1";
const d = enabled ? describe : describe.skip;

d("buyer finds a part, supplier quotes, order completes", async () => {
  // Local mock Razorpay API so the online-payment flow runs without live keys.
  let mockOrderSeq = 0;
  const mockRazorpay = enabled
    ? Bun.serve({
        port: 0,
        async fetch(req) {
          const url = new URL(req.url);
          if (req.method === "POST" && url.pathname === "/v1/orders") {
            const body = (await req.json()) as { amount: number; currency: string; receipt: string };
            return Response.json({
              id: `order_e2e${++mockOrderSeq}`,
              amount: body.amount,
              currency: body.currency || "INR",
              receipt: body.receipt,
              status: "created",
            });
          }
          return new Response("not found", { status: 404 });
        },
      })
    : null;
  if (mockRazorpay) {
    process.env.RAZORPAY_KEY_ID = "rzp_test_e2e_key";
    process.env.RAZORPAY_KEY_SECRET = "e2e_razorpay_key_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "e2e_razorpay_webhook_secret";
    process.env.RAZORPAY_API_BASE_URL = `http://127.0.0.1:${mockRazorpay.port}`;
  }
  afterAll(() => {
    mockRazorpay?.stop(true);
  });

  const { app } = await import("../src/index");
  const { db } = await import("../src/db");
  const S = await import("../src/db/schema");
  const run = Date.now().toString(36);

  const call = async (method: string, path: string, opts: { cookie?: string; org?: string; body?: unknown; raw?: string; headers?: Record<string, string> } = {}) => {
    const res = await app.handle(
      new Request(`http://localhost${path}`, {
        method,
        headers: {
          ...(opts.raw === undefined ? { "content-type": "application/json" } : {}),
          origin: "http://localhost:3000",
          ...(opts.cookie ? { cookie: opts.cookie } : {}),
          ...(opts.org ? { "x-organization-id": opts.org } : {}),
          ...(opts.headers ?? {}),
        },
        body: opts.raw !== undefined ? opts.raw : opts.body === undefined ? undefined : JSON.stringify(opts.body),
      }),
    );
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, json, headers: res.headers };
  };

  const signUp = async (name: string, role?: string) => {
    const email = `${name}-${run}@example.com`;
    const r = await call("POST", "/api/auth/sign-up/email", { body: { email, password: "correct-horse-battery", name } });
    expect(r.status).toBe(200);
    await db.update(S.user).set({ emailVerified: true, ...(role ? { role } : {}) }).where(eq(S.user.email, email));
    const s = await call("POST", "/api/auth/sign-in/email", { body: { email, password: "correct-horse-battery" } });
    expect(s.status).toBe(200);
    const cookie = s.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    return { email, cookie, id: s.json.user.id as string };
  };

  const randomPan = () => {
    const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const r = (n: number) => Array.from({ length: n }, () => L[Math.floor(Math.random() * L.length)]).join("");
    return `${r(3)}C${r(1)}${String(Math.floor(Math.random() * 9000) + 1000)}${r(1)}`;
  };

  const bizBody = (type: string, name: string, lat: number, lng: number) => ({
    businessType: type,
    legalName: `${name} Pvt Ltd`,
    tradeName: name,
    constitution: "private_limited",
    gstin: makeGstin("27", randomPan()),
    addressLine1: "Plot 12, MIDC Hingna",
    city: "Nagpur",
    district: "Nagpur",
    pincode: "440016",
    lat,
    lng,
    contactPhone: "98765 43210",
    contactEmail: `${name.toLowerCase().replace(/\s/g, "")}@example.com`,
    offersDelivery: true,
    deliveryRadiusKm: 20,
    acceptTerms: true,
  });

  let buyer: Awaited<ReturnType<typeof signUp>>, dealer: typeof buyer, staff: typeof buyer, tech: typeof buyer;
  let buyerOrg: string, dealerOrg: string, itemId: string, requestId: string, quoteId: string, orderId: string, code: string;

  beforeAll(async () => {
    // Roles must be set before sign-in: sessions are cookie-cached for 5 minutes.
    [buyer, dealer, staff, tech] = [await signUp("buyer"), await signUp("dealer"), await signUp("staff", "admin"), await signUp("technician")];
  });

  test("unauthenticated and unverified access is refused", async () => {
    expect((await call("GET", "/v1/me")).status).toBe(401);
    expect((await call("GET", "/v1/inventory", { cookie: buyer.cookie })).status).toBe(400); // no active business
  });

  test("register businesses with GSTIN validation", async () => {
    const bad = await call("POST", "/v1/businesses", { cookie: buyer.cookie, body: { ...bizBody("manufacturer", "Bad Co", 21.1, 78.98), gstin: "27AAPFU0939F1ZX" } });
    expect(bad.status).toBe(422);
    const b = await call("POST", "/v1/businesses", { cookie: buyer.cookie, body: bizBody("manufacturer", "Vidarbha Castings", 21.1015, 78.9806) });
    expect(b.status).toBe(201);
    buyerOrg = b.json.organization.id;
    expect(b.json.business.pan).toHaveLength(10);
    expect(b.json.business.contactPhone).toBe("+919876543210");
    // Shop-floor technician (maintenance role) in the buyer's business, for substitute approval.
    await db.insert(S.member).values({ id: crypto.randomUUID(), organizationId: buyerOrg, userId: tech.id, role: "maintenance", createdAt: new Date() });
    const d2 = await call("POST", "/v1/businesses", { cookie: dealer.cookie, body: bizBody("dealer", "Hingna Bearing House", 21.11, 78.99) });
    expect(d2.status).toBe(201);
    dealerOrg = d2.json.organization.id;
  });

  test("staff RBAC: only verifiers can approve; approval flips status", async () => {
    await db.update(S.businessProfile).set({ verificationStatus: "pending" }).where(inArray(S.businessProfile.organizationId, [buyerOrg, dealerOrg]));
    expect((await call("POST", `/v1/admin/businesses/${dealerOrg}/verification`, { cookie: buyer.cookie, body: { decision: "approve" } })).status).toBe(403);
    for (const org of [dealerOrg, buyerOrg]) {
      const r = await call("POST", `/v1/admin/businesses/${org}/verification`, { cookie: staff.cookie, body: { decision: "approve" } });
      expect(r.status).toBe(200);
      expect(r.json.status).toBe("verified");
    }
  });

  test("dealer lists stock manually and via messy CSV", async () => {
    const r = await call("POST", "/v1/inventory", {
      cookie: dealer.cookie, org: dealerOrg,
      body: { title: "SKF bearing 6205 2RS", rawPartNumber: "6205-2RS", brandText: "SKF", quantity: 5, unitPricePaise: 45000, gstRatePercent: 18 },
    });
    expect(r.status).toBe(201);
    expect(r.json.normalizedPartNumber).toBe("62052RS");
    itemId = r.json.id;
    const csv = 'Part No,Description,Qty,Make,Rate,UOM\nB-52,"V belt, B section",12,Fenner,"₹ 310.50",Nos\n,,,,\nE2E-X5ME1,Omron prox sensor,x,Omron,2400,pcs\n';
    const imp = await call("POST", "/v1/inventory/import", { cookie: dealer.cookie, org: dealerOrg, body: { filename: "stock.csv", csv } });
    expect(imp.status).toBe(202);
    expect(imp.json.status).toBe("completed");
    expect(imp.json.createdRows).toBe(1);
    expect(imp.json.errors[0].message).toContain("quantity");
  });

  test("buyer posts a line-down request for the FAG equivalent and instantly sees nearby SKF stock", async () => {
    const r = await call("POST", "/v1/requests", {
      cookie: buyer.cookie, org: buyerOrg,
      body: { title: "Bearing for conveyor drive", rawPartNumber: "6205-2RSR", brandText: "FAG", quantity: 2, urgency: "line_down", machineInfo: "Conveyor #3 tail pulley" },
    });
    expect(r.status).toBe(201);
    requestId = r.json.request.id;
    expect(r.json.request.code).toMatch(/^REQ-/);
    const hit = r.json.inStockNearby.find((m: any) => m.itemId === itemId);
    expect(hit).toBeTruthy();
    expect(hit.textScore).toBeGreaterThanOrEqual(0.95); // matched through catalog cross-reference
    expect(r.json.request.recipientsCount).toBeGreaterThanOrEqual(1);
    // Smart Match: wave 1 alerts at most the five best suppliers, recorded with wave 1.
    expect(r.json.request.recipientsCount).toBeLessThanOrEqual(5);
    expect(r.json.request.waveCount).toBe(1);
    const recips = await db.select().from(S.requestRecipient).where(eq(S.requestRecipient.requestId, requestId));
    expect(recips.length).toBe(r.json.request.recipientsCount);
    expect(recips.every((x) => x.wave === 1)).toBe(true);
  });

  test("supplier sees it in the inbox; budget and exact location are hidden", async () => {
    const inbox = await call("GET", "/v1/requests/incoming", { cookie: dealer.cookie, org: dealerOrg });
    expect(inbox.json.items.some((i: any) => i.id === requestId && i.reason === "stock_match")).toBe(true);
    const det = await call("GET", `/v1/requests/${requestId}`, { cookie: dealer.cookie, org: dealerOrg });
    expect(det.json.view).toBe("supplier");
    expect(det.json.request.lat).toBeUndefined();
    expect(det.json.request.maxBudgetPaise).toBeUndefined();
    expect(det.json.buyer.gstinMasked).toContain("XXXX");
  });

  test("chat blocks phone numbers before an order", async () => {
    const th = await call("POST", "/v1/threads", { cookie: dealer.cookie, org: dealerOrg, body: { requestId } });
    expect(th.status).toBe(200);
    const blocked = await call("POST", `/v1/threads/${th.json.id}/messages`, { cookie: dealer.cookie, org: dealerOrg, body: { body: "call me 9876543210" } });
    expect(blocked.status).toBe(422);
    const ok = await call("POST", `/v1/threads/${th.json.id}/messages`, { cookie: dealer.cookie, org: dealerOrg, body: { body: "SKF original, C3 clearance. Can be ready in 30 min." } });
    expect(ok.status).toBe(201);
  });

  test("dealer quotes; condition rules enforced", async () => {
    const bad = await call("POST", `/v1/requests/${requestId}/quotes`, {
      cookie: dealer.cookie, org: dealerOrg,
      body: { partDescription: "Used bearing", condition: "used_working", quantity: 2, unitPricePaise: 20000, fulfilmentMode: "pickup", etaMinutes: 30 },
    });
    expect(bad.status).toBe(422);
    const q = await call("POST", `/v1/requests/${requestId}/quotes`, {
      cookie: dealer.cookie, org: dealerOrg,
      body: { inventoryItemId: itemId, partDescription: "SKF 6205-2RSH (equivalent of FAG 6205-2RSR)", partNumber: "6205-2RSH", brandText: "SKF", isEquivalent: true, condition: "new", quantity: 2, unitPricePaise: 45000, gstRatePercent: 18, fulfilmentMode: "seller_delivery", deliveryFeePaise: 10000, etaMinutes: 45, warrantyDays: 90 },
    });
    expect(q.status).toBe(201);
    quoteId = q.json.id;
    const dup = await call("POST", `/v1/requests/${requestId}/quotes`, {
      cookie: dealer.cookie, org: dealerOrg,
      body: { partDescription: "again", condition: "new", quantity: 1, unitPricePaise: 1, fulfilmentMode: "pickup", etaMinutes: 1 },
    });
    expect(dup.status).toBe(409); // one live quote per supplier
  });

  test("V4 substitute finder verifies alternatives and requires technician approval", async () => {
    // Unavailable bearing: the rule engine still returns verified alternatives with the dimension comparison.
    const subs = await call("GET", `/v1/requests/${requestId}/substitutes`, { cookie: buyer.cookie, org: buyerOrg });
    expect(subs.status).toBe(200);
    expect(subs.json.found).toBe(true);
    expect(subs.json.requested).toMatchObject({ designation: "6205", boreMm: 25, odMm: 52, widthMm: 15, seal: "2RS" });
    const cross = subs.json.alternatives.find((a: any) => a.partNumber === "6205-2RSH");
    expect(cross).toBeTruthy();
    expect(cross.verified).toBe(true);
    expect(cross.comparison).toMatchObject({
      boreMm: { requested: 25, candidate: 25, matches: true },
      odMm: { requested: 52, candidate: 52, matches: true },
      widthMm: { requested: 15, candidate: 15, matches: true },
    });
    expect(cross.stockCount).toBeGreaterThanOrEqual(1);
    const tableAlt = subs.json.alternatives.find((a: any) => a.partNumber === "6205-ZZ");
    expect(tableAlt?.verified).toBe(true);
    expect(tableAlt.warning).toContain("Metal shield");

    // The equivalent quote carries the rule check and cannot be accepted before approval.
    const det = await call("GET", `/v1/requests/${requestId}`, { cookie: buyer.cookie, org: buyerOrg });
    const qView = det.json.quotes.find((x: any) => x.id === quoteId);
    expect(qView.requiresApproval).toBe(true);
    expect(qView.substituteCheck.verified).toBe(true);
    const blocked = await call("POST", `/v1/quotes/${quoteId}/accept`, { cookie: buyer.cookie, org: buyerOrg, body: {} });
    expect(blocked.status).toBe(409);
    expect(blocked.json.error.code).toBe("TECHNICIAN_APPROVAL_REQUIRED");

    // Another business can't approve it.
    expect((await call("POST", `/v1/quotes/${quoteId}/approve-substitute`, { cookie: dealer.cookie, org: dealerOrg, body: {} })).status).toBe(404);

    // The maintenance technician approves; who approved is recorded on the quote.
    const appr = await call("POST", `/v1/quotes/${quoteId}/approve-substitute`, {
      cookie: tech.cookie, org: buyerOrg,
      body: { note: "Bore and OD checked against old bearing; shield OK for dry area" },
    });
    expect(appr.status).toBe(200);
    expect(appr.json.substituteApprovedByName).toBe("technician");
    expect(appr.json.substituteApproverRole).toBe("maintenance");
    expect(appr.json.substituteApprovalNote).toContain("Bore and OD");
  });

  test("buyer accepts → order with GST, snapshots, stock reserved", async () => {
    const a = await call("POST", `/v1/quotes/${quoteId}/accept`, { cookie: buyer.cookie, org: buyerOrg, body: { buyerPoNumber: "PO-778" } });
    expect(a.status).toBe(201);
    orderId = a.json.order.id;
    code = a.json.handoverCode;
    expect(a.json.order.substituteApproval).toMatchObject({
      approvedByName: "technician",
      approverRole: "maintenance",
      note: "Bore and OD checked against old bearing; shield OK for dry area",
    });
    expect(code).toMatch(/^[0-9]{6}$/);
    expect(a.json.order.handoverCodeHash).toBeUndefined();
    expect(a.json.order.subtotalPaise).toBe(90000);
    expect(a.json.order.cgstPaise + a.json.order.sgstPaise).toBe(18000); // (900+100) * 18%
    expect(a.json.order.totalPaise).toBe(118000);
    expect(a.json.order.sellerSnapshot.gstin).toHaveLength(15);
    const [it] = await db.select().from(S.inventoryItem).where(eq(S.inventoryItem.id, itemId));
    expect(it!.reservedQuantity).toBe(2);
    const again = await call("POST", `/v1/quotes/${quoteId}/accept`, { cookie: buyer.cookie, org: buyerOrg, body: {} });
    expect(again.status).toBe(409);
  });

  test("order lifecycle: rider booking, live tracking, handover code", async () => {
    expect((await call("POST", `/v1/orders/${orderId}/status`, { cookie: buyer.cookie, org: buyerOrg, body: { status: "confirmed" } })).status).toBe(403);
    expect((await call("POST", `/v1/orders/${orderId}/status`, { cookie: dealer.cookie, org: dealerOrg, body: { status: "confirmed" } })).status).toBe(200);
    expect((await call("POST", `/v1/orders/${orderId}/status`, { cookie: dealer.cookie, org: dealerOrg, body: { status: "completed" } })).status).toBe(409);

    // Rider booking: only the seller, only for delivery orders, transitions to out_for_delivery.
    const buyerBook = await call("POST", `/v1/orders/${orderId}/delivery`, { cookie: buyer.cookie, org: buyerOrg, body: { riderName: "Raju", riderPhone: "9876543210" } });
    expect(buyerBook.status).toBe(403);
    const badPhone = await call("POST", `/v1/orders/${orderId}/delivery`, { cookie: dealer.cookie, org: dealerOrg, body: { riderName: "Raju", riderPhone: "123" } });
    expect(badPhone.status).toBe(422);
    const book = await call("POST", `/v1/orders/${orderId}/delivery`, {
      cookie: dealer.cookie, org: dealerOrg,
      body: { riderName: "Raju Yadav", riderPhone: "98765 43210", vehicleNumber: "MH31 AB 1234" },
    });
    expect(book.status).toBe(201);
    expect(book.json.orderStatus).toBe("out_for_delivery");
    expect(book.json.delivery).toMatchObject({ status: "booked", riderName: "Raju Yadav", riderPhone: "+919876543210", vehicleNumber: "MH31 AB 1234" });
    const token = book.json.delivery.trackingToken as string;
    expect(token).toHaveLength(32);
    expect(book.json.delivery.trackingUrl).toContain(`/track/${token}`);

    // Both parties see rider details + live tracking URL on the order.
    const partyDet = await call("GET", `/v1/orders/${orderId}`, { cookie: buyer.cookie, org: buyerOrg });
    expect(partyDet.json.order.status).toBe("out_for_delivery");
    expect(partyDet.json.delivery).toMatchObject({ riderName: "Raju Yadav", status: "booked", trackingToken: token });

    // Public tokenized tracking page (JSON + HTML) needs no cookie.
    const pubTrack = await call("GET", `/v1/track/${token}`);
    expect(pubTrack.status).toBe(200);
    expect(pubTrack.json.order.code).toBe(partyDet.json.order.code);
    expect(pubTrack.json.order.partDescription).toContain("6205");
    expect(pubTrack.json.delivery).toMatchObject({ riderName: "Raju Yadav", riderPhone: "+919876543210", status: "booked" });
    expect(pubTrack.json.delivery.dropLat).not.toBeNull();
    expect(pubTrack.json.events.map((e: any) => e.status)).toEqual(["booked"]);
    expect(pubTrack.json.delivery.trackingToken).toBeUndefined();
    const pageHtml = await call("GET", `/track/${token}`);
    expect(pageHtml.status).toBe(200);
    expect(pageHtml.headers.get("content-type")).toContain("text/html");
    expect(String(pageHtml.json)).toContain("Raju Yadav");
    expect(String(pageHtml.json)).toContain(partyDet.json.order.code);
    expect((await call("GET", "/v1/track/not-a-real-token-000000000000")).status).toBe(404);

    // Rider browser shares live location/status with the capability token.
    const ping = await call("POST", `/v1/track/${token}/location`, {
      body: { lat: 21.106, lng: 78.983, status: "picked_up", note: "Picked up from counter" },
    });
    expect(ping.status).toBe(200);
    expect(ping.json.status).toBe("picked_up");
    expect(ping.json.distanceRemainingKm).toBeGreaterThan(0);
    const sellerPing = await call("POST", `/v1/orders/${orderId}/delivery/location`, {
      cookie: dealer.cookie, org: dealerOrg,
      body: { lat: 21.103, lng: 78.981, status: "in_transit" },
    });
    expect(sellerPing.status).toBe(200);
    expect(sellerPing.json.delivery.status).toBe("in_transit");
    expect(sellerPing.json.delivery.distanceRemainingKm).toBeLessThan(ping.json.distanceRemainingKm);
    const afterPing = await call("GET", `/v1/track/${token}`);
    expect(afterPing.json.delivery).toMatchObject({ status: "in_transit", currentLat: 21.103, currentLng: 78.981 });
    expect(afterPing.json.delivery.lastLocationAt).not.toBeNull();
    expect(afterPing.json.events.map((e: any) => e.status)).toEqual(["booked", "picked_up", "in_transit"]);

    const wrong = code === "000000" ? "111111" : "000000";
    expect((await call("POST", `/v1/orders/${orderId}/status`, { cookie: dealer.cookie, org: dealerOrg, body: { status: "delivered", handoverCode: wrong } })).status).toBe(422);
    expect((await call("POST", `/v1/orders/${orderId}/status`, { cookie: dealer.cookie, org: dealerOrg, body: { status: "delivered", handoverCode: code } })).status).toBe(200);
    const [it] = await db.select().from(S.inventoryItem).where(eq(S.inventoryItem.id, itemId));
    expect(it!.quantity).toBe(3);
    expect(it!.reservedQuantity).toBe(0);
    const done = await call("POST", `/v1/orders/${orderId}/status`, { cookie: buyer.cookie, org: buyerOrg, body: { status: "completed" } });
    expect(done.status).toBe(200);
    const det = await call("GET", `/v1/orders/${orderId}`, { cookie: buyer.cookie, org: buyerOrg });
    expect(det.json.events.map((e: any) => e.toStatus)).toEqual(["placed", "confirmed", "out_for_delivery", "delivered", "completed"]);
    expect(det.json.delivery.status).toBe("delivered");
    expect(det.json.delivery.deliveredAt).not.toBeNull();
    const closedTrack = await call("GET", `/v1/track/${token}`);
    expect(closedTrack.json.delivery.status).toBe("delivered");
    expect(closedTrack.json.events.map((e: any) => e.status)).toEqual(["booked", "picked_up", "in_transit", "delivered"]);
    expect((await call("POST", `/v1/track/${token}/location`, { body: { lat: 21.1, lng: 78.98 } })).status).toBe(409);
    expect(det.json.counterparty.phone).toBe("+919876543210");
    const [req] = await db.select().from(S.partRequest).where(eq(S.partRequest.id, requestId));
    expect(req!.status).toBe("fulfilled");
  });

  test("online payment: env-gated Razorpay order, signature verification and signed webhook", async () => {
    const buyerDet = await call("GET", `/v1/orders/${orderId}`, { cookie: buyer.cookie, org: buyerOrg });
    expect(buyerDet.json.order.paymentStatus).toBe("unpaid");
    expect(buyerDet.json.onlinePaymentsEnabled).toBe(true);

    // Only the buyer side can start a payment.
    const sellerPay = await call("POST", `/v1/orders/${orderId}/payments`, { cookie: dealer.cookie, org: dealerOrg, body: {} });
    expect(sellerPay.status).toBe(403);

    const pay1 = await call("POST", `/v1/orders/${orderId}/payments`, { cookie: buyer.cookie, org: buyerOrg, body: {} });
    expect(pay1.status).toBe(201);
    expect(pay1.json.amountPaise).toBe(118000);
    expect(pay1.json.currency).toBe("INR");
    expect(pay1.json.status).toBe("created");
    expect(pay1.json.providerOrderId).toMatch(/^order_e2e/);
    expect(pay1.json.checkoutUrl).toContain("/pay/");
    expect(pay1.json.payToken).toBeUndefined();
    const token1 = String(pay1.json.checkoutUrl).split("/pay/")[1]!;
    expect(token1).toHaveLength(32);

    // Hosted checkout page renders without auth; repeated create reuses the open attempt.
    const page1 = await call("GET", `/pay/${token1}`);
    expect(page1.status).toBe(200);
    expect(page1.headers.get("content-type")).toContain("text/html");
    expect(String(page1.json)).toContain(buyerDet.json.order.code);
    expect(String(page1.json)).toContain("Razorpay");
    const pay1Again = await call("POST", `/v1/orders/${orderId}/payments`, { cookie: buyer.cookie, org: buyerOrg, body: {} });
    expect(pay1Again.status).toBe(200);
    expect(pay1Again.json.providerOrderId).toBe(pay1.json.providerOrderId);
    expect((await call("GET", "/pay/not-a-real-token-000000000000")).status).toBe(404);

    // Failed attempt via signed webhook; bad webhook signature is rejected.
    const failedRaw = JSON.stringify({
      event: "payment.failed",
      payload: { payment: { entity: { id: "pay_failed1", order_id: pay1.json.providerOrderId, error_description: "Insufficient funds" } } },
    });
    const failedSig = createHmac("sha256", "e2e_razorpay_webhook_secret").update(failedRaw).digest("hex");
    const badHook = await call("POST", "/v1/payments/webhook/razorpay", { raw: failedRaw, headers: { "x-razorpay-signature": "0".repeat(64) } });
    expect(badHook.status).toBe(422);
    const failedHook = await call("POST", "/v1/payments/webhook/razorpay", { raw: failedRaw, headers: { "x-razorpay-signature": failedSig } });
    expect(failedHook.status).toBe(200);
    expect(failedHook.json).toMatchObject({ ok: true, event: "payment.failed", status: "failed" });

    // A failed attempt is not reused: a new payment creates a fresh Razorpay order.
    const pay2 = await call("POST", `/v1/orders/${orderId}/payments`, { cookie: buyer.cookie, org: buyerOrg, body: {} });
    expect(pay2.status).toBe(201);
    expect(pay2.json.providerOrderId).not.toBe(pay1.json.providerOrderId);
    const token2 = String(pay2.json.checkoutUrl).split("/pay/")[1]!;

    // Checkout callback: wrong signature rejected, valid HMAC marks the order paid.
    const badVerify = await call("POST", "/v1/payments/razorpay/verify", {
      body: { razorpay_order_id: pay2.json.providerOrderId, razorpay_payment_id: "pay_ok123", razorpay_signature: "0".repeat(64) },
    });
    expect(badVerify.status).toBe(422);
    expect(badVerify.json.error.code).toBe("INVALID_PAYMENT_SIGNATURE");
    const goodSig = createHmac("sha256", "e2e_razorpay_key_secret").update(`${pay2.json.providerOrderId}|pay_ok123`).digest("hex");
    const goodVerify = await call("POST", "/v1/payments/razorpay/verify", {
      body: { razorpay_order_id: pay2.json.providerOrderId, razorpay_payment_id: "pay_ok123", razorpay_signature: goodSig },
    });
    expect(goodVerify.status).toBe(200);
    expect(goodVerify.json).toMatchObject({ ok: true, paymentStatus: "paid", orderPaymentStatus: "paid", alreadyProcessed: false });
    const repeatVerify = await call("POST", "/v1/payments/razorpay/verify", {
      body: { razorpay_order_id: pay2.json.providerOrderId, razorpay_payment_id: "pay_ok123", razorpay_signature: goodSig },
    });
    expect(repeatVerify.status).toBe(200);
    expect(repeatVerify.json.alreadyProcessed).toBe(true);
    expect((await call("POST", `/v1/orders/${orderId}/payments`, { cookie: buyer.cookie, org: buyerOrg, body: {} })).status).toBe(409);

    const paidDet = await call("GET", `/v1/orders/${orderId}`, { cookie: buyer.cookie, org: buyerOrg });
    expect(paidDet.json.order.paymentStatus).toBe("paid");
    expect(paidDet.json.events.some((e: any) => String(e.note ?? "").includes("Paid online via razorpay (pay_ok123)"))).toBe(true);
    const paidPage = await call("GET", `/pay/${token2}`);
    expect(paidPage.status).toBe(200);
    expect(String(paidPage.json)).toContain("Payment received");

    // Signed webhook for the same capture is idempotent; amount mismatch is refused.
    const capturedRaw = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_ok123", order_id: pay2.json.providerOrderId, amount: 118000, method: "upi" } } },
    });
    const capturedSig = createHmac("sha256", "e2e_razorpay_webhook_secret").update(capturedRaw).digest("hex");
    const capturedHook = await call("POST", "/v1/payments/webhook/razorpay", { raw: capturedRaw, headers: { "x-razorpay-signature": capturedSig } });
    expect(capturedHook.status).toBe(200);
    expect(capturedHook.json).toMatchObject({ ok: true, event: "payment.captured", paymentStatus: "paid", alreadyProcessed: true });
    const mismatchRaw = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_ok123", order_id: pay2.json.providerOrderId, amount: 1, method: "upi" } } },
    });
    const mismatchSig = createHmac("sha256", "e2e_razorpay_webhook_secret").update(mismatchRaw).digest("hex");
    expect((await call("POST", "/v1/payments/webhook/razorpay", { raw: mismatchRaw, headers: { "x-razorpay-signature": mismatchSig } })).status).toBe(422);
  });

  test("stock recommendations: nearby demand suggests a new part, adding enough stock clears it", async () => {
    const recPn = `RC-${run}`.toUpperCase();
    const recKey = recPn.replace(/[^0-9A-Z]/g, "");
    const reqRes = await call("POST", "/v1/requests", {
      cookie: buyer.cookie, org: buyerOrg,
      body: { title: "Line sensor for conveyor", rawPartNumber: recPn, brandText: "Omron", quantity: 3, urgency: "line_down" },
    });
    expect(reqRes.status).toBe(201);

    const recs = await call("GET", "/v1/inventory/recommendations", { cookie: dealer.cookie, org: dealerOrg });
    expect(recs.status).toBe(200);
    expect(recs.json.radiusKm).toBeGreaterThanOrEqual(25);
    expect(recs.json.demandWindowDays).toBe(90);
    expect(recs.json.salesWindowDays).toBe(180);
    const rec = recs.json.items.find((i: any) => i.key === `pn:${recKey}`);
    expect(rec).toMatchObject({
      title: "Line sensor for conveyor",
      partNumber: recPn,
      brandText: "Omron",
      suggestedQuantity: 2,
      availableQuantity: 0,
      gapQuantity: 2,
      listingStatus: "none",
      source: "nearby_demand",
      inventoryItemId: null,
    });
    expect(rec.signals).toMatchObject({ requestsLast90d: 1, lineDownRequests: 1, unmetRequests: 1, requestedQuantity: 3, ordersLast180d: 0 });
    // The 6205 bearing already has 3 in stock (suggested 2), so it is not recommended.
    expect(recs.json.items.some((i: any) => i.key === "pn:62052RS")).toBe(false);
    const limited = await call("GET", "/v1/inventory/recommendations?limit=1", { cookie: dealer.cookie, org: dealerOrg });
    expect(limited.json.items).toHaveLength(1);

    // The buyer factory sees its own request counted as own demand.
    const buyerRecs = await call("GET", "/v1/inventory/recommendations", { cookie: buyer.cookie, org: buyerOrg });
    expect(buyerRecs.status).toBe(200);
    const ownRec = buyerRecs.json.items.find((i: any) => i.key === `pn:${recKey}`);
    expect(ownRec?.signals.ownRequestsLast90d).toBe(1);

    // Dealer stocks 2 (matching the suggestion); the recommendation clears.
    const add = await call("POST", "/v1/inventory", {
      cookie: dealer.cookie, org: dealerOrg,
      body: { title: "Line sensor for conveyor", rawPartNumber: recPn.toLowerCase(), brandText: "Omron", quantity: 2, unitPricePaise: 250000, gstRatePercent: 18 },
    });
    expect(add.status).toBe(201);
    const after = await call("GET", "/v1/inventory/recommendations", { cookie: dealer.cookie, org: dealerOrg });
    expect(after.json.items.some((i: any) => i.key === `pn:${recKey}`)).toBe(false);
    expect((await call("GET", "/v1/inventory/recommendations", { cookie: buyer.cookie })).status).toBe(400);
  });

  test("review updates seller reputation; one review per side", async () => {
    const r = await call("POST", `/v1/orders/${orderId}/reviews`, { cookie: buyer.cookie, org: buyerOrg, body: { rating: 5, onTime: true, partAsDescribed: true, comment: "Line running in 1 hour!" } });
    expect(r.status).toBe(201);
    expect((await call("POST", `/v1/orders/${orderId}/reviews`, { cookie: buyer.cookie, org: buyerOrg, body: { rating: 1 } })).status).toBe(409);
    const pub = await call("GET", `/v1/businesses/${dealerOrg}`, { cookie: buyer.cookie, org: buyerOrg });
    expect(pub.json.rating).toEqual({ avg: 5, count: 1 });
    expect(pub.json.ordersCompleted).toBe(1);
    expect(pub.json.pan).toBeUndefined();
  });

  test("dashboard and admin metrics", async () => {
    const dash = await call("GET", "/v1/me/dashboard", { cookie: dealer.cookie, org: dealerOrg });
    expect(dash.status).toBe(200);
    expect(dash.json.seller.activeListings).toBeGreaterThanOrEqual(2);
    const m = await call("GET", "/v1/admin/metrics", { cookie: staff.cookie });
    expect(m.status).toBe(200);
    expect(m.json.minutesToFirstQuote.p50).not.toBeNull();
  });
});
