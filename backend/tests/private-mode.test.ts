/**
 * Private mode (docs/private-mode.md). The promise: until an offer is accepted, neither side can tell who
 * the other one is, and nobody ever learns that a private factory has a part unless it chooses to offer it.
 *
 * The end-to-end half doesn't trust field names. It searches the raw text of every response the other side
 * can get for anything that identifies the business. Run: E2E=1 bun test tests/private-mode.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { CELL_ERROR_KM, cellCentre, haversineKm, mayBeWithin } from "../src/lib/geo";
import { harness, type CallOptions, type Reply } from "./harness";

const HIDDEN_BUYER = { id: null, hidden: true, name: "Buyer (name hidden)", verificationStatus: "verified" };
const HIDDEN_SELLER = { id: null, hidden: true, name: "Seller (name hidden)", verificationStatus: "verified" };

describe("a hidden business can't be located", () => {
  const point = () => ({ lat: 8 + Math.random() * 28, lng: 69 + Math.random() * 28 });

  test("two factories in the same cell answer every distance question identically", () => {
    for (let i = 0; i < 500; i++) {
      const a = point();
      const [lat, lng] = [cellCentre(a.lat), cellCentre(a.lng)];
      const b = { lat: lat + (Math.random() - 0.5) * 0.0449, lng: lng + (Math.random() - 0.5) * 0.0449 };
      const from = { lat: a.lat + (Math.random() - 0.5) * 0.4, lng: a.lng + (Math.random() - 0.5) * 0.4 };
      const radius = Math.random() * 30;
      expect(mayBeWithin(a, from, radius)).toBe(mayBeWithin(b, from, radius));
    }
  });

  test("the cell never hides a factory that really is in range", () => {
    for (let i = 0; i < 500; i++) {
      const a = point();
      expect(haversineKm(a.lat, a.lng, cellCentre(a.lat), cellCentre(a.lng))).toBeLessThanOrEqual(CELL_ERROR_KM);
      const from = { lat: a.lat + (Math.random() - 0.5) * 0.4, lng: a.lng + (Math.random() - 0.5) * 0.4 };
      expect(mayBeWithin(a, from, haversineKm(a.lat, a.lng, from.lat, from.lng))).toBe(true);
    }
  });
});

const d = process.env.E2E === "1" ? describe : describe.skip;

d("text and files that would name a hidden business", async () => {
  const { identifies } = await import("../src/lib/privacy");
  const { newUploadFolder, ownsUploadFolder } = await import("../src/lib/upload-folder");
  const { signedPhotoUrl } = await import("../src/lib/imagekit");
  const asha = { legalName: "Asha Forge Works Pvt. Ltd.", tradeName: "Asha Forge", gstin: "27AAPFU0939F1ZV", pan: "AAPFU0939F", contactPhone: "+919876501234", website: "https://www.ashaforge.in/about", addressLine1: "Survey 44, Wadi Naka" };

  test.each([
    "Collect from Asha Forge, gate 2",
    "ASHA-FORGE WORKS stock",
    "Bill from asha forge works private limited",
    "GSTIN 27AAPFU0939F1ZV",
    "call 98765 01234",
    "call +91-9876501234",
    "write to stores@gmail.com",
    "see ashaforge.in",
    "Pickup: Survey 44 Wadi Naka",
    "Pickup at Plot No. B-17",
  ])("caught: %s", (text) => expect(identifies(text, asha)).toBe(true));

  test.each([
    "SKF 6205-2RS, original box, 2 pieces at Rs 450 per unit",
    "Forged coupling, 40 mm bore, used 6 months",
    "मूळ SKF बेअरिंग, ३० मिनिटांत तयार",
    "3RT2026-1AP00 contactor, serial 8804417702",
  ])("allowed: %s", (text) => expect(identifies(text, asha)).toBe(false));

  test("a generic word in a name is not banned, the full name is", () => {
    const metal = { ...asha, legalName: "Metal Co.", tradeName: null, website: null };
    expect(identifies("metal shielded bearing", metal)).toBe(false);
    expect(identifies("ask for Metal Co", metal)).toBe(true);
  });

  test("upload folders don't say whose they are, and can't be claimed by someone else", () => {
    const org = "01a28a67-e246-7755-8533-ef675ff66516";
    const [one, two] = [newUploadFolder("request_image", org), newUploadFolder("request_image", org)];
    expect(one).not.toContain(org);
    expect(one).not.toBe(two); // two photos can't be linked to one business
    expect(ownsUploadFolder(`${one}/photo.jpg`, "request_image", org)).toBe(true);
    expect(ownsUploadFolder(`${one}/photo.jpg`, "request_image", "another-business")).toBe(false);
    expect(ownsUploadFolder(`${one}/photo.jpg`, "invoice", org)).toBe(false);
    expect(ownsUploadFolder(`${one}/../x/photo.jpg`, "request_image", org)).toBe(false);
    expect(ownsUploadFolder(`/orgs/${org}/request_image/photo.jpg`, "request_image", org)).toBe(false);
  });

  test("photo links strip metadata, and the signature covers that", () => {
    const [url, changed] = ["https://ik.example/a/p.jpg", "https://ik.example/a/q.jpg"].map((u) => new URL(signedPhotoUrl(u)));
    expect(url!.searchParams.get("tr")).toBe("md-false");
    expect(url!.searchParams.get("ik-s")).toMatch(/^[0-9a-f]{40}$/);
    expect(url!.searchParams.get("ik-s")).not.toBe(changed!.searchParams.get("ik-s"));
  });
});

d("a rival factory has the part", async () => {
  const { db, S, run, call, signUp, bizBody, verify } = await harness();
  const { cellDistanceKmSql } = await import("../src/lib/geo");
  // Random letters, so parts left by earlier runs aren't fuzzy matches for this one.
  const PN = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => String.fromCharCode(65 + (b % 26))).join("");
  const stockTitle = `${PN} unit`;

  type Account = Awaited<ReturnType<typeof signUp>> & { name: string; org: string };
  let seller: Account, buyer: Account, dealer: Account;
  let sellerSecrets: string[], buyerSecrets: string[];
  const fillers = Array.from({ length: 5 }, () => crypto.randomUUID());
  let itemId: string, bearingId: string, requestId: string, quoteId: string, dealerQuoteId: string, orderId: string;

  const as = (a: Account, body?: unknown): CallOptions => ({ cookie: a.cookie, org: a.org, body });

  /** Everything that tells someone who this business is. */
  const secretsOf = async (a: Account) => {
    const [r] = await db.select({ p: S.businessProfile, o: S.organization }).from(S.businessProfile).innerJoin(S.organization, eq(S.organization.id, S.businessProfile.organizationId)).where(eq(S.businessProfile.organizationId, a.org));
    const { p, o } = r!;
    const maskedGstin = `${p.gstin!.slice(0, 2)}XXXXX${p.gstin!.slice(7, 11)}XXXX`;
    return [a.org, a.id, a.email, a.name, o.name, o.slug, p.legalName, p.gstin!, p.pan!, maskedGstin, p.contactPhone.slice(-10), p.contactEmail, p.addressLine1, String(p.lat), String(p.lng), "9871", "4.93", "3127"];
  };

  /** Like `call`, but fails if the raw response contains any of `secrets`. */
  const blind = (secrets: string[]) => async (method: string, path: string, opts?: CallOptions): Promise<Reply> => {
    const r = await call(method, path, opts);
    for (const s of secrets) if (r.text.toLowerCase().includes(s.toLowerCase())) throw new Error(`${method} ${path} gives away "${s}":\n${r.text.slice(0, 1500)}`);
    return r;
  };
  let asBuyer: ReturnType<typeof blind>, asSeller: ReturnType<typeof blind>;

  const postRequest = (body: Record<string, unknown> = {}) => ({ title: `Spare ${PN}`, rawPartNumber: PN, quantity: 2, urgency: "line_down", ...body });
  const offer = (body: Record<string, unknown> = {}) => ({ partDescription: "Spindle encoder, tested", partNumber: PN, condition: "new", quantity: 2, unitPricePaise: 450000, fulfilmentMode: "pickup", etaMinutes: 45, ...body });

  beforeAll(async () => {
    const make = async (who: string, type: string, name: string, lat: number, lng: number, over: Record<string, unknown>): Promise<Account> => {
      const u = await signUp(who);
      const r = await call("POST", "/v1/businesses", { cookie: u.cookie, body: { ...bizBody(type, name, lat, lng), ...over } });
      expect(r.status).toBe(201);
      return { ...u, name: who, org: r.json.organization.id };
    };
    seller = await make("zetaowner", "manufacturer", `Zetaforge ${run}`, 21.10733, 78.99377, { contactPhone: "9123400011", addressLine1: "Survey 71, Zetaforge Lane" });
    buyer = await make("rivalowner", "manufacturer", `Rivalcast ${run}`, 21.09511, 78.97233, { contactPhone: "9123400022", addressLine1: "Survey 9, Rivalcast Road" });
    dealer = await make("shop", "dealer", `Opentrade ${run}`, 21.1009, 78.9801, { contactPhone: "9123400033" });
    await verify([seller.org, buyer.org, dealer.org]);
    // Enough open suppliers to fill an alert wave, so a private match would show if it took a place or was counted.
    for (const [i, id] of fillers.entries()) {
      const { tradeName, acceptTerms, gstin, ...rest } = bizBody("dealer", `Filler ${i} ${run}`, 21.1 + i / 1000, 78.98);
      await db.insert(S.organization).values({ id, name: tradeName, slug: id, createdAt: new Date() });
      await db.insert(S.businessProfile).values({ ...rest, tradeName, organizationId: id, state: "Maharashtra", stateCode: "27", verificationStatus: "verified" } as typeof S.businessProfile.$inferInsert);
    }
    // The best-known business in town: if it were public it would top every list.
    await db.update(S.businessProfile).set({ ordersCompleted: 9871, ratingAvg: "4.93", ratingCount: 3127 }).where(eq(S.businessProfile.organizationId, seller.org));
    [sellerSecrets, buyerSecrets] = [await secretsOf(seller), await secretsOf(buyer)];
    [asBuyer, asSeller] = [blind(sellerSecrets), blind(buyerSecrets)];
  });

  // Leave nothing behind that would match real requests in a development database.
  afterAll(async () => {
    const orgs = [seller.org, buyer.org, dealer.org];
    await db.delete(S.organization).where(inArray(S.organization.id, fillers));
    await db.update(S.partRequest).set({ status: "cancelled" }).where(inArray(S.partRequest.organizationId, orgs));
    await db.update(S.businessProfile).set({ verificationStatus: "unverified" }).where(inArray(S.businessProfile.organizationId, orgs));
  });

  test("factories start private, dealers start public", async () => {
    const mode = async (a: Account) => (await call("GET", "/v1/businesses/mine", as(a))).json.find((b: any) => b.id === a.org).privateMode;
    expect([await mode(seller), await mode(buyer), await mode(dealer)]).toEqual([true, true, false]);
  });

  test("listing a part changes nothing anyone else can see", async () => {
    const [category] = await db.select().from(S.partCategory).where(eq(S.partCategory.slug, "fasteners"));
    const count = async () => (await call("GET", "/v1/browse/categories")).json.find((c: any) => c.id === category!.id).itemCount;
    const before = { count: await count(), ask: (await call("POST", "/v1/requests", as(buyer, postRequest()))).json };

    const add = await call("POST", "/v1/inventory", as(seller, { title: stockTitle, rawPartNumber: PN, brandText: "Zetabrand", categoryId: category!.id, quantity: 5, unitPricePaise: 400000 }));
    expect(add.status).toBe(201);
    itemId = add.json.id;
    bearingId = (await call("POST", "/v1/inventory", as(seller, { title: "SKF bearing 6205", rawPartNumber: "6205-2RSH", brandText: "SKF", quantity: 9, unitPricePaise: 41000 }))).json.id;

    // From here on its stock ids count as secrets too: they would link one offer to the next.
    asBuyer = blind([...sellerSecrets, itemId, bearingId]);

    // Neither its name nor the part, by search, suggestion, filter, id, cart or category count.
    const look = blind([...sellerSecrets, itemId, bearingId, PN]);
    const guest = [`search?q=${PN}`, `search?q=${PN}&lat=21.1&lng=78.98&sort=nearest`, `suggest?q=${PN}%20unit`, `items?sellerId=${seller.org}`, "items?limit=50&sellerType=manufacturer", "featured", "brands?q=Zeta"];
    for (const path of guest) await look("GET", `/v1/browse/${path}`);
    expect((await look("GET", `/v1/browse/search?q=${PN}`)).json.total).toBe(0);
    expect((await look("GET", `/v1/browse/items/${itemId}`)).status).toBe(404);
    const lookName = blind(sellerSecrets); // these two echo the id they were asked about
    expect((await lookName("POST", "/v1/browse/cart/price", { body: { lines: [{ inventoryItemId: itemId, quantity: 1 }] } })).json.unavailable).toHaveLength(1);
    expect(await count()).toBe(before.count);
    expect((await look("GET", `/v1/inventory/search?q=${PN}`, as(buyer))).json).toEqual([]);
    // Knowing the item's id from before it went private doesn't help either.
    expect((await look("POST", "/v1/orders", as(buyer, { inventoryItemId: itemId, quantity: 1, fulfilmentMode: "pickup" }))).status).toBe(404);
    expect((await lookName("POST", "/v1/orders/checkout", as(buyer, { lines: [{ inventoryItemId: itemId, quantity: 1, fulfilmentMode: "pickup" }] }))).json.failed[0].error).toBe("Listing not found");

    // The same request gets the same answer whether or not a private factory has the part.
    const after = (await asBuyer("POST", "/v1/requests", as(buyer, postRequest()))).json;
    requestId = after.request.id;
    const answer = ({ request, inStockNearby }: any) => {
      const { id, code, createdAt, updatedAt, lastWaveAt, expiresAt, ...rest } = request;
      return { ...rest, inStockNearby: inStockNearby.map((s: any) => s.itemId) };
    };
    expect(answer(after)).toEqual(answer(before.ask));
    expect(after.request.recipientsCount).toBe(5);

    // ...but it was asked, on top of the suppliers the buyer is told about.
    const [asked] = await db.select().from(S.requestRecipient).where(and(eq(S.requestRecipient.requestId, requestId), eq(S.requestRecipient.organizationId, seller.org)));
    expect(asked).toMatchObject({ reason: "stock_match", matchedItemId: itemId });
    await db.update(S.partRequest).set({ status: "cancelled" }).where(eq(S.partRequest.id, before.ask.request.id));
  });

  test("the buyer's own tools don't reveal the match", async () => {
    expect((await asBuyer("GET", `/v1/requests/${requestId}`, as(buyer))).json.quotes).toEqual([]);
    expect((await asBuyer("GET", `/v1/requests/${requestId}/matches`, as(buyer))).json).toEqual([]);
    const bearing = (await asBuyer("POST", "/v1/requests", as(buyer, { title: "Bearing", rawPartNumber: "6205-2RSR", quantity: 1, urgency: "planned" }))).json.request.id;
    await asBuyer("GET", `/v1/requests/${bearing}/substitutes`, as(buyer));
    await asBuyer("POST", `/v1/requests/${bearing}/widen`, as(buyer, { radiusKm: 100 }));
    // Approving a substitute returns the offer: that has to be the buyer's version of it too.
    const sub = await call("POST", `/v1/requests/${bearing}/quotes`, as(seller, offer({ partDescription: "SKF 6205-2RSH", partNumber: "6205-2RSH", isEquivalent: true, quantity: 1, inventoryItemId: bearingId })));
    expect((await asBuyer("POST", `/v1/quotes/${sub.json.id}/approve-substitute`, as(buyer, { note: "Checked bore and seal" }))).json).toMatchObject({ sellerHidden: true, substituteApproverRole: "owner" });
    // The approver works for the buyer. The seller learns that it was approved, not by whom.
    for (const path of [`/v1/requests/${bearing}`, "/v1/quotes/mine"]) {
      const r = await asSeller("GET", path, as(seller));
      const mine = r.json.myQuote ?? r.json.items.find((q: any) => q.id === sub.json.id);
      expect(mine).toMatchObject({ substituteApprovedByName: null, substituteApprovedByUserId: null, substituteApproverRole: "owner" });
    }
    expect((await call("POST", `/v1/quotes/${sub.json.id}/reject`, as(buyer, { reason: `Rivalcast ${run} has its own` }))).status).toBe(422);

    // A rival who knows the factory's id can't test whether a request reached it.
    const probe = (org: string) => asBuyer("POST", "/v1/threads", as(buyer, { requestId, sellerOrganizationId: org }));
    const [asked, neverAsked] = [await probe(seller.org), await probe(buyer.org)];
    expect(asked.status).toBe(403);
    expect(asked.json.error.message).toBe(neverAsked.json.error.message);
    expect((await call("GET", `/v1/businesses/${seller.org}`, as(buyer))).status).toBe(404);
    for (const path of [`get-full-organization?organizationId=${seller.org}`, `list-members?organizationId=${seller.org}`]) {
      const r = await call("GET", `/api/auth/organization/${path}`, { cookie: buyer.cookie });
      expect(r.status).toBeGreaterThanOrEqual(400);
    }
  });

  test("the factory with the part sees the need, not who is asking", async () => {
    // Links that name the buyer: its id in an old folder, its name in the file name. Only the clean one is shown.
    const media = await db
      .insert(S.mediaAsset)
      .values([`orgs/${buyer.org}/request_image/a.jpg`, `u/abc/rivalcast-${run}.jpg`, "u/def/1797-x1.jpg"].map((path, i) => ({ providerFileId: `t-${run}-${i}`, organizationId: buyer.org, filePath: `/${path}`, url: `https://ik.example/${path}`, mimeType: "image/jpeg", purpose: "request_image" as const, isPrivate: true })))
      .returning({ id: S.mediaAsset.id });
    await db.insert(S.requestMedia).values(media.map((m, i) => ({ requestId, mediaId: m.id, sortOrder: i })));

    const inbox = await asSeller("GET", "/v1/requests/incoming", as(seller));
    expect(inbox.json.items.find((i: any) => i.id === requestId)).toMatchObject({ reason: "stock_match", buyerHidden: true, buyerName: "Buyer (name hidden)", buyerVerified: true, distanceKm: null });
    const det = await asSeller("GET", `/v1/requests/${requestId}`, as(seller));
    expect(det.json.buyer).toEqual(HIDDEN_BUYER);
    expect(det.json.request).toMatchObject({ buyerHidden: true, distanceKm: null, inDeliveryArea: true });
    expect(det.json.request.media.map((m: any) => m.url.split("?")[0])).toEqual(["https://ik.example/u/def/1797-x1.jpg"]);
    expect(det.json.routing).toMatchObject({ distanceKm: null, matchScore: null });
    const near = await asSeller("GET", "/v1/requests/nearby?radiusKm=50", as(seller));
    expect(near.json.find((r: any) => r.id === requestId)).toMatchObject({ buyerHidden: true, distanceKm: null });
    expect((await asSeller("GET", `/v1/businesses/${buyer.org}`, as(seller))).status).toBe(404);
    await asSeller("GET", "/v1/me/notifications", as(seller));
    // Dealers get the same view: nobody is told whose line is down.
    expect((await asSeller("GET", `/v1/requests/${requestId}`, as(dealer))).json.buyer).toEqual(HIDDEN_BUYER);
  });

  test("the buyer can't name itself by accident", async () => {
    const r = await call("POST", "/v1/requests", as(buyer, postRequest({ description: `Urgent for Rivalcast ${run}` })));
    expect(r.status).toBe(422);
    expect(r.json.error.details.field).toBe("description");
    expect((await call("PATCH", `/v1/requests/${requestId}`, as(buyer, { machineInfo: "Lathe at Survey 9, Rivalcast Road" }))).status).toBe(422);
  });

  test("an offer from the factory shows the deal and nothing about the factory", async () => {
    for (const notes of [`Collect from Zetaforge ${run}`, "Call 98220 11223", "Pickup at plot 71"]) {
      expect((await call("POST", `/v1/requests/${requestId}/quotes`, as(seller, offer({ notes })))).status).toBe(422);
    }
    const q = await call("POST", `/v1/requests/${requestId}/quotes`, as(seller, offer({ inventoryItemId: itemId, notes: "Tested last week" })));
    expect(q.status).toBe(201);
    quoteId = q.json.id;
    const open = await call("POST", `/v1/requests/${requestId}/quotes`, as(dealer, offer({ unitPricePaise: 500000 })));
    expect(open.status).toBe(201);
    dealerQuoteId = open.json.id;

    const det = await asBuyer("GET", `/v1/requests/${requestId}`, as(buyer));
    const [hidden, named] = [quoteId, dealerQuoteId].map((id) => det.json.quotes.find((x: any) => x.id === id));
    expect(hidden).toMatchObject({ seller: HIDDEN_SELLER, sellerHidden: true, distanceKm: null, unitPricePaise: 450000, etaMinutes: 45, notes: "Tested last week" });
    for (const id of ["organizationId", "createdByUserId", "inventoryItemId"]) expect(hidden).not.toHaveProperty(id);
    expect(named.seller.name).toBe(`Opentrade ${run}`);
    await asBuyer("GET", "/v1/me/notifications", as(buyer));
  });

  test("they can chat without learning who they are talking to", async () => {
    const th = await asBuyer("POST", "/v1/threads", as(buyer, { requestId, quoteId }));
    expect(th.status).toBe(200);
    expect(th.json.sellerOrganizationId).toBeNull();
    const url = `/v1/threads/${th.json.id}/messages`;
    expect((await asBuyer("POST", url, as(buyer, { body: "Is it the 1024 pulse version?" }))).status).toBe(201);
    for (const body of [`Yes, this is Zetaforge ${run}`, "Yes, call 9123400011"]) expect((await call("POST", url, as(seller, { body }))).status).toBe(422);
    expect((await asSeller("POST", url, as(seller, { body: "Yes, 1024 pulses" }))).status).toBe(201);
    const [file] = await db.insert(S.mediaAsset).values({ providerFileId: `t-${run}-chat`, organizationId: seller.org, filePath: `/u/abc/zetaforge-${run}-test.pdf`, url: "https://ik.example/x.pdf", purpose: "message_attachment", isPrivate: true }).returning();
    expect((await call("POST", url, as(seller, { mediaId: file!.id }))).status).toBe(422);

    const [toBuyer, toSeller] = [await asBuyer("GET", url, as(buyer)), await asSeller("GET", url, as(seller))];
    expect(toBuyer.json.items.map((m: any) => m.senderOrganizationId)).toEqual([null, buyer.org]);
    expect(toSeller.json.items.map((m: any) => m.senderOrganizationId)).toEqual([seller.org, null]);
    expect((await asBuyer("GET", "/v1/threads", as(buyer))).json[0]).toMatchObject({ counterpartyId: null, counterpartyHidden: true, counterpartyName: "Seller (name hidden)" });
    expect((await asSeller("GET", "/v1/threads", as(seller))).json[0]).toMatchObject({ counterpartyId: null, counterpartyHidden: true, counterpartyName: "Buyer (name hidden)" });
    await asBuyer("GET", "/v1/me/notifications", as(buyer));
    await asSeller("GET", "/v1/me/notifications", as(seller));
  });

  test("accepting names the buyer to the factory, and still not the factory to the buyer", async () => {
    const a = await asBuyer("POST", `/v1/quotes/${quoteId}/accept`, as(buyer, {}));
    expect(a.status).toBe(201);
    orderId = a.json.order.id;
    expect(a.json.order).toMatchObject({ status: "placed", sellerHidden: true, sellerOrganizationId: null });
    const det = await asBuyer("GET", `/v1/orders/${orderId}`, as(buyer));
    expect(det.json.counterparty).toMatchObject({ organizationId: null, phone: "", address: "" });
    for (const path of ["/v1/orders", `/v1/requests/${requestId}`, "/v1/threads", "/v1/me/notifications"]) await asBuyer("GET", path, as(buyer));
    expect((await asBuyer("POST", `/v1/orders/${orderId}/payments`, as(buyer, {}))).status).toBe(409);
    expect((await call("GET", `/v1/businesses/${seller.org}`, as(buyer))).status).toBe(404);

    expect((await call("POST", `/v1/orders/${orderId}/invoice`, as(seller, { mediaId: "not-needed-here", invoiceNumber: "INV-1" }))).status).toBe(409);

    // The factory's last look: it knows who wants the part before anyone knows who has it.
    const view = await call("GET", `/v1/orders/${orderId}`, as(seller));
    expect(view.json.order.sellerHidden).toBe(true);
    expect(view.json.counterparty.legalName).toBe(`Rivalcast ${run} Pvt Ltd`);
    expect((await call("GET", `/v1/requests/${requestId}`, as(seller))).json.buyer.name).toBe(`Rivalcast ${run}`);
    expect((await call("GET", "/v1/threads", as(seller))).json[0].counterpartyName).toBe(`Rivalcast ${run}`);
    expect((await call("GET", "/v1/me/notifications", as(seller))).json.items[0].title).toBe(`Rivalcast ${run} accepted your offer`);
  });

  test("a factory that declines is never named, and the buyer gets its other offer back", async () => {
    const decline = (note: string) => call("POST", `/v1/orders/${orderId}/status`, as(seller, { status: "cancelled", note }));
    expect((await decline(`Zetaforge ${run} can't sell to you`)).status).toBe(422);
    expect((await decline("Can't spare it after all")).status).toBe(200);

    const det = await asBuyer("GET", `/v1/orders/${orderId}`, as(buyer));
    expect(det.json.order).toMatchObject({ status: "cancelled", sellerHidden: true, cancelledByOrganizationId: null, cancelReason: "Can't spare it after all" });
    for (const path of ["/v1/orders", "/v1/threads", "/v1/me/notifications"]) await asBuyer("GET", path, as(buyer));
    const { request, quotes } = (await asBuyer("GET", `/v1/requests/${requestId}`, as(buyer))).json;
    expect(request.status).toBe("quoted");
    const status = Object.fromEntries(quotes.map((q: any) => [q.id, q.status]));
    expect(status).toEqual({ [quoteId]: "withdrawn", [dealerQuoteId]: "submitted" });
  });

  test("confirming the order names the factory, for that deal only", async () => {
    const q = await call("POST", `/v1/requests/${requestId}/quotes`, as(seller, offer()));
    const a = await asBuyer("POST", `/v1/quotes/${q.json.id}/accept`, as(buyer, {}));
    // A store keeper can't decline orders, so it doesn't get to be the one who gives the name away either.
    const keeper = await signUp("zetastore");
    await db.insert(S.member).values({ id: crypto.randomUUID(), organizationId: seller.org, userId: keeper.id, role: "store_keeper", createdAt: new Date() });
    expect((await call("POST", `/v1/orders/${a.json.order.id}/status`, { cookie: keeper.cookie, org: seller.org, body: { status: "confirmed" } })).status).toBe(403);
    await asBuyer("GET", `/v1/orders/${a.json.order.id}`, as(buyer));
    expect((await call("POST", `/v1/orders/${a.json.order.id}/status`, as(seller, { status: "confirmed" }))).status).toBe(200);

    const det = await call("GET", `/v1/orders/${a.json.order.id}`, as(buyer));
    expect(det.json.order.sellerHidden).toBe(false);
    expect(det.json.counterparty).toMatchObject({ legalName: `Zetaforge ${run} Pvt Ltd`, phone: "+919123400011", address: expect.stringContaining("Survey 71") });
    expect((await call("GET", "/v1/me/notifications", as(buyer))).json.items[0].body).toContain(`Zetaforge ${run}`);
    expect((await call("GET", `/v1/businesses/${seller.org}`, as(buyer))).status).toBe(200);
    expect((await call("GET", "/v1/threads", as(buyer))).json[0].counterpartyName).toBe(`Zetaforge ${run}`);

    // Next request, clean slate on both sides.
    const next = (await asBuyer("POST", "/v1/requests", as(buyer, postRequest({ quantity: 1 })))).json.request.id;
    expect((await asSeller("GET", `/v1/requests/${next}`, as(seller))).json.buyer).toEqual(HIDDEN_BUYER);
    expect((await call("POST", `/v1/requests/${next}/quotes`, as(seller, offer({ quantity: 1 })))).status).toBe(201);
    const view = async () => (await asBuyer("GET", `/v1/requests/${next}`, as(buyer))).json.quotes[0].seller;
    expect(await view()).toEqual(HIDDEN_SELLER);

    // Going public lists the stock, but keeps the promise made on offers already sent.
    const setMode = (privateMode: boolean) => call("PATCH", "/v1/businesses/me", as(seller, { privateMode }));
    const shown = async () => ({
      listings: (await call("GET", `/v1/browse/search?q=${PN}`)).json.total,
      topSeller: (await call("GET", "/v1/browse/featured")).json.topSellers.some((s: any) => s.id === seller.org),
    });
    expect((await setMode(false)).status).toBe(200);
    expect(await shown()).toEqual({ listings: 1, topSeller: true });
    expect(await view()).toEqual(HIDDEN_SELLER);
    await setMode(true);
    expect(await shown()).toEqual({ listings: 0, topSeller: false });
  });

  test("private stock is not sent to the AI provider", async () => {
    const { EmbeddingError, providers } = await import("../src/lib/embeddings");
    const { indexListingText } = await import("../src/jobs/embeddings");
    await call("POST", "/v1/inventory", as(dealer, { title: `Dealer sample ${run}`, quantity: 1 }));
    const sent: string[] = [];
    const saved = providers.gemini.index;
    // Records what it is given, then acts as if the provider were down so no vectors are stored.
    providers.gemini.index = { embedDocuments: async (docs: string[]) => { sent.push(...docs); throw new EmbeddingError("offline", "gemini", 503); } } as never;
    await indexListingText(200).finally(() => { providers.gemini.index = saved; });
    expect(sent.some((doc) => doc.includes(`Dealer sample ${run}`))).toBe(true);
    expect(sent.filter((doc) => doc.includes(PN))).toEqual([]);
  });

  test("the database places a private factory by its cell, like the rest of the code", async () => {
    const [r] = await db.select({ km: cellDistanceKmSql(S.businessProfile.lat, S.businessProfile.lng, 21.05, 78.9) }).from(S.businessProfile).where(eq(S.businessProfile.organizationId, seller.org));
    expect(Number(r!.km)).toBeCloseTo(haversineKm(cellCentre(21.10733), cellCentre(78.99377), 21.05, 78.9), 6);
  });
});
