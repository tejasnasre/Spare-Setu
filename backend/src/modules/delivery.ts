/**
 * Delivery rider booking + live tracking.
 *
 * - Seller books a rider on a delivery order; that moves the order to
 *   `out_for_delivery` and creates a shareable public tracking link.
 * - Both buyer and seller see rider details + live location on the order.
 * - The rider opens GET /track/:token in a browser (no login/app) to share
 *   location from their phone; the same token powers GET /v1/track/:token.
 */
import { Elysia, t } from "elysia";
import { and, asc, eq, or } from "drizzle-orm";
import { db } from "../db";
import { businessProfile, deliveryEvent, order, orderDelivery } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { sideOf, transition } from "../lib/orders";
import { newTrackingToken, presentDelivery, publicDelivery, trackingUrl, updateDeliveryProgress } from "../lib/delivery";
import { notifyOrg } from "../lib/notify";
import { audit } from "../lib/audit";
import { conflict, forbidden, notFound, unprocessable } from "../lib/errors";
import { normalizeIndianMobile } from "../lib/validators/india";
import { escapeHtml } from "../lib/email";
import { Id, Lat, Lng, oneOf } from "./_shared";

type OrderRow = typeof order.$inferSelect;
type DeliveryRow = typeof orderDelivery.$inferSelect;

const TokenT = t.String({ minLength: 16, maxLength: 80, pattern: "^[A-Za-z0-9_-]+$" });
const ProgressBody = t.Object({
  lat: t.Optional(Lat),
  lng: t.Optional(Lng),
  status: t.Optional(oneOf(["picked_up", "in_transit"])),
  note: t.Optional(t.String({ maxLength: 200 })),
});

async function loadPartyOrder(id: string, orgId: string) {
  const [o] = await db
    .select()
    .from(order)
    .where(and(eq(order.id, id), or(eq(order.buyerOrganizationId, orgId), eq(order.sellerOrganizationId, orgId))));
  if (!o) throw notFound("Order");
  return o;
}

async function findByToken(token: string): Promise<{ d: DeliveryRow; o: OrderRow }> {
  const [row] = await db
    .select({ d: orderDelivery, o: order })
    .from(orderDelivery)
    .innerJoin(order, eq(order.id, orderDelivery.orderId))
    .where(eq(orderDelivery.trackingToken, token));
  if (!row) throw notFound("Tracking link");
  return row;
}

const STATUS_LABEL: Record<string, string> = {
  booked: "Rider booked",
  picked_up: "Picked up",
  in_transit: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  placed: "Order placed",
  confirmed: "Confirmed",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "Disputed",
};

function trackingPage(token: string, data: { d: DeliveryRow; o: OrderRow; events: (typeof deliveryEvent.$inferSelect)[] } | null): string {
  const tokenLiteral = JSON.stringify(token).replace(/</g, "\\u003c");
  if (!data) {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tracking link not found · Spare Setu</title><style>body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:48px 20px;text-align:center;background:#fafaf9;color:#262626}h1{font-size:20px}</style></head><body><h1>Tracking link not found</h1><p>This tracking link is invalid or has expired. Ask the seller for a new link.</p></body></html>`;
  }
  const { d, o, events: eventList } = data;
  const pub = publicDelivery(d, o);
  const buyerName = o.buyerSnapshot.tradeName ?? o.buyerSnapshot.legalName;
  const sellerName = o.sellerSnapshot.tradeName ?? o.sellerSnapshot.legalName;
  const active = ["booked", "picked_up", "in_transit"].includes(d.status) && ["confirmed", "out_for_delivery"].includes(o.status);
  const eventsHtml = eventList
    .map(
      (e) =>
        `<li><b>${escapeHtml(STATUS_LABEL[e.status] ?? e.status)}</b> — ${escapeHtml(new Date(e.createdAt).toLocaleString("en-IN"))}${e.note ? ` · ${escapeHtml(e.note)}` : ""}</li>`,
    )
    .join("");
  const mapsLink =
    pub.dropLat != null && pub.dropLng != null
      ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${pub.dropLat},${pub.dropLng}" target="_blank" rel="noopener">Open drop location in Maps</a>`
      : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Track ${escapeHtml(o.code)} · Spare Setu</title>
<style>
  :root { color-scheme: light; }
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; padding: 20px; background: #fafaf9; color: #262626; }
  main { max-width: 520px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
  .card { background: #fff; border: 1px solid #e7e5e4; border-radius: 14px; padding: 16px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #78716c; margin: 0 0 8px; }
  p { margin: 4px 0; line-height: 1.45; }
  .muted { color: #78716c; font-size: 13px; }
  .status { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #fef3c7; color: #7c2d12; font-weight: 600; font-size: 13px; }
  button { border: 0; border-radius: 10px; padding: 12px 14px; font-size: 15px; font-weight: 600; background: #f59e0a; color: #000; width: 100%; margin-top: 8px; cursor: pointer; }
  button.secondary { background: #f5f5f4; color: #262626; }
  a { color: #c2410c; }
  ul { margin: 0; padding-left: 18px; }
  li { margin: 6px 0; }
  .row { display: flex; gap: 8px; }
  .row button { flex: 1; }
</style>
</head>
<body>
<main>
  <div class="card">
    <h1>Order ${escapeHtml(o.code)}</h1>
    <p>${escapeHtml(String(o.quantity))} × ${escapeHtml(o.partSnapshot.description)}</p>
    <p class="muted">${escapeHtml(sellerName)} → ${escapeHtml(buyerName)}</p>
    <p><span id="status" class="status">${escapeHtml(STATUS_LABEL[d.status] ?? d.status)}</span>
       <span id="order-status" class="muted">${escapeHtml(ORDER_STATUS_LABEL[o.status] ?? o.status)}</span></p>
  </div>
  <div class="card">
    <h2>Rider</h2>
    <p><b id="rider-name">${escapeHtml(d.riderName)}</b>${d.vehicleNumber ? ` · <span id="vehicle">${escapeHtml(d.vehicleNumber)}</span>` : ""}</p>
    <p><a id="rider-phone" href="tel:${escapeHtml(d.riderPhone)}">${escapeHtml(d.riderPhone)}</a></p>
    <p class="muted">Drop: <span id="drop-label">${escapeHtml(pub.dropLabel ?? "Buyer address")}</span></p>
    <div id="maps">${mapsLink}</div>
  </div>
  <div class="card">
    <h2>Live location</h2>
    <p id="location-line" class="muted">${pub.lastLocationAt ? `Updated ${escapeHtml(new Date(pub.lastLocationAt).toLocaleTimeString("en-IN"))}` : "Not shared yet"}</p>
    <p id="distance-line">${pub.distanceRemainingKm != null ? `${pub.distanceRemainingKm} km to drop` : ""}</p>
    <div id="live-links"></div>
    ${
      active
        ? `<button id="share-btn" type="button">Share my live location</button>
    <div class="row">
      <button class="secondary" type="button" data-status="picked_up">Mark picked up</button>
      <button class="secondary" type="button" data-status="in_transit">On the way</button>
    </div>
    <p class="muted">Location is shared only while this page is open. Allow location access when your browser asks.</p>`
        : `<p class="muted">${d.status === "delivered" ? "This delivery is complete." : d.status === "cancelled" ? "This delivery was cancelled." : "Tracking is read-only now."}</p>`
    }
  </div>
  <div class="card">
    <h2>Timeline</h2>
    <ul id="events">${eventsHtml}</ul>
  </div>
</main>
<script>
(function () {
  var TOKEN = ${tokenLiteral};
  var ACTIVE = ${active ? "true" : "false"};
  var labels = ${JSON.stringify(STATUS_LABEL)};
  var orderLabels = ${JSON.stringify(ORDER_STATUS_LABEL)};
  var $ = function (id) { return document.getElementById(id); };
  function post(body) {
    return fetch("/v1/track/" + encodeURIComponent(TOKEN) + "/location", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) { return r.json().then(function (j) { throw new Error((j.error && j.error.message) || "Could not update"); }); } return r.json(); });
  }
  function render(data) {
    var d = data.delivery;
    var status = $("status"), orderStatus = $("order-status");
    if (status) status.textContent = labels[d.status] || d.status;
    if (orderStatus) orderStatus.textContent = orderLabels[data.order.status] || data.order.status;
    var loc = $("location-line");
    if (loc) {
      loc.textContent = d.lastLocationAt
        ? "Updated " + new Date(d.lastLocationAt).toLocaleTimeString("en-IN") + (d.locationNote ? " · " + d.locationNote : "")
        : "Not shared yet";
    }
    var dist = $("distance-line");
    if (dist) dist.textContent = d.distanceRemainingKm != null ? d.distanceRemainingKm + " km to drop" : "";
    var links = $("live-links");
    if (links) {
      links.innerHTML = "";
      if (d.currentLat != null && d.currentLng != null) {
        var a = document.createElement("a");
        a.href = "https://www.google.com/maps/search/?api=1&query=" + d.currentLat + "," + d.currentLng;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "Open live location (" + d.currentLat.toFixed(5) + ", " + d.currentLng.toFixed(5) + ")";
        links.appendChild(a);
      }
    }
    var list = $("events");
    if (list) {
      list.innerHTML = "";
      (data.events || []).forEach(function (e) {
        var li = document.createElement("li");
        var b = document.createElement("b");
        b.textContent = labels[e.status] || e.status;
        li.appendChild(b);
        li.appendChild(document.createTextNode(" — " + new Date(e.createdAt).toLocaleString("en-IN") + (e.note ? " · " + e.note : "")));
        list.appendChild(li);
      });
    }
  }
  function refresh() {
    fetch("/v1/track/" + encodeURIComponent(TOKEN))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data) render(data); })
      .catch(function () {});
  }
  if (ACTIVE) setInterval(refresh, 8000);
  ACTIVE && refresh();
  var watchId = null;
  var lastSent = 0;
  var shareBtn = $("share-btn");
  if (shareBtn) {
    shareBtn.addEventListener("click", function () {
      if (!navigator.geolocation) { alert("This browser cannot share location."); return; }
      if (watchId != null) { navigator.geolocation.clearWatch(watchId); }
      shareBtn.textContent = "Sharing location… tap to stop";
      watchId = navigator.geolocation.watchPosition(
        function (pos) {
          var now = Date.now();
          if (now - lastSent < 10000) return;
          lastSent = now;
          post({ lat: pos.coords.latitude, lng: pos.coords.longitude }).then(refresh).catch(function (e) { alert(e.message); });
        },
        function (err) { alert("Location permission needed: " + err.message); },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
      );
    });
  }
  document.querySelectorAll("[data-status]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      post({ status: btn.getAttribute("data-status") }).then(function () { refresh(); window.location.reload(); }).catch(function (e) { alert(e.message); });
    });
  });
})();
</script>
</body>
</html>`;
}

export const deliveryModule = new Elysia({ tags: ["Delivery"] })
  .use(http)
  .use(context)
  /** Seller books (or updates) a rider for a delivery order; first booking dispatches the order. */
  .post(
    "/v1/orders/:id/delivery",
    async ({ params, body, biz, user, ip, set }) => {
      const o = await loadPartyOrder(params.id, biz.id);
      if (sideOf(o, biz.id) !== "seller") throw forbidden("Only the seller books a rider");
      if (o.fulfilmentMode === "pickup") throw unprocessable("This order is for pickup; rider booking is only for delivery orders");
      if (!["confirmed", "out_for_delivery"].includes(o.status)) {
        throw conflict(o.status === "placed" ? "Confirm the order before booking a rider" : `Order is ${o.status}`);
      }
      const riderName = body.riderName.trim();
      if (!riderName) throw unprocessable("Rider name is required");
      const riderPhone = normalizeIndianMobile(body.riderPhone);
      if (!riderPhone) throw unprocessable("Enter a valid 10-digit rider mobile number");
      const vehicleNumber = body.vehicleNumber?.trim() || null;

      const [existing] = await db.select().from(orderDelivery).where(eq(orderDelivery.orderId, o.id));
      if (existing?.status === "delivered") throw conflict("Delivery is already completed");

      let orderStatus: OrderRow["status"] = o.status;
      if (o.status === "confirmed") {
        await transition({
          orderId: o.id,
          to: "out_for_delivery",
          side: "seller",
          actorUserId: user.id,
          actorOrgId: biz.id,
          note: `Rider ${riderName} booked`,
        });
        orderStatus = "out_for_delivery";
      }

      const [sellerProfile] = await db
        .select({ lat: businessProfile.lat, lng: businessProfile.lng })
        .from(businessProfile)
        .where(eq(businessProfile.organizationId, o.sellerOrganizationId));
      const pickupLabel = o.sellerSnapshot.tradeName ?? o.sellerSnapshot.legalName;
      const dropLabel = o.deliveryAddress ?? o.buyerSnapshot.address;
      let delivery: DeliveryRow;
      let created = false;
      if (!existing) {
        const inserted = await db
          .insert(orderDelivery)
          .values({
            orderId: o.id,
            riderName,
            riderPhone,
            vehicleNumber,
            trackingToken: newTrackingToken(),
            pickupLabel,
            pickupLat: sellerProfile?.lat ?? null,
            pickupLng: sellerProfile?.lng ?? null,
            dropLabel,
            dropLat: o.deliveryLat,
            dropLng: o.deliveryLng,
            bookedByUserId: user.id,
          })
          .returning();
        delivery = inserted[0]!;
        created = true;
        await db.insert(deliveryEvent).values({ deliveryId: delivery.id, status: "booked", note: `Rider ${riderName} booked` });
      } else {
        const reset = existing.status === "cancelled";
        const updatedDelivery = await db
          .update(orderDelivery)
          .set({
            riderName,
            riderPhone,
            vehicleNumber,
            bookedByUserId: user.id,
            pickupLabel,
            pickupLat: sellerProfile?.lat ?? null,
            pickupLng: sellerProfile?.lng ?? null,
            dropLabel,
            dropLat: o.deliveryLat,
            dropLng: o.deliveryLng,
            ...(reset
              ? {
                  status: "booked" as const,
                  trackingToken: newTrackingToken(),
                  currentLat: null,
                  currentLng: null,
                  lastLocationAt: null,
                  locationNote: null,
                  startedAt: null,
                  deliveredAt: null,
                  cancelledAt: null,
                }
              : {}),
          })
          .where(eq(orderDelivery.id, existing.id))
          .returning();
        delivery = updatedDelivery[0]!;
        await db
          .insert(deliveryEvent)
          .values({ deliveryId: existing.id, status: reset ? "booked" : existing.status, note: `Rider updated to ${riderName}` });
      }

      void notifyOrg(o.buyerOrganizationId, { order: ["read"] }, {
        type: "order.status",
        title: `${o.code}: Rider ${riderName} is on the way`,
        body: `${riderName}${vehicleNumber ? ` (${vehicleNumber})` : ""} is delivering your order. Track live in the order.`,
        data: { orderId: o.id, deliveryId: delivery!.id, status: orderStatus },
      });
      await audit({
        actorUserId: user.id,
        organizationId: biz.id,
        action: "order.delivery_booked",
        entityType: "order",
        entityId: o.id,
        ip,
        meta: { deliveryId: delivery!.id, riderName, created },
      });
      set.status = created ? 201 : 200;
      return { delivery: presentDelivery(delivery!, o), orderStatus };
    },
    {
      business: { can: { order: ["fulfil"] } },
      rateLimit: { max: 30, windowSec: 600, scope: "order.delivery.book" },
      params: t.Object({ id: Id }),
      body: t.Object({
        riderName: t.String({ minLength: 1, maxLength: 80 }),
        riderPhone: t.String({ minLength: 6, maxLength: 20 }),
        vehicleNumber: t.Optional(t.String({ maxLength: 30 })),
      }),
      detail: { summary: "Book a delivery rider; first booking moves a confirmed order to out_for_delivery" },
    },
  )
  /** Seller (or seller's device on behalf of rider) pushes a live location / status update. */
  .post(
    "/v1/orders/:id/delivery/location",
    async ({ params, body, biz, user, ip }) => {
      const o = await loadPartyOrder(params.id, biz.id);
      if (sideOf(o, biz.id) !== "seller") throw forbidden("Only the seller updates delivery location");
      const [d] = await db.select().from(orderDelivery).where(eq(orderDelivery.orderId, o.id));
      if (!d) throw notFound("Delivery");
      const updated = await updateDeliveryProgress(d.id, body);
      if (body.status && body.status !== d.status) {
        void notifyOrg(o.buyerOrganizationId, { order: ["read"] }, {
          type: "order.status",
          title: `${o.code}: ${body.status === "picked_up" ? "Rider picked up your part" : "Rider is on the way"}`,
          body: `${updated.riderName} updated the delivery status. Track live in the order.`,
          data: { orderId: o.id, deliveryId: d.id, status: o.status },
        });
        await audit({ actorUserId: user.id, organizationId: biz.id, action: "order.delivery_status", entityType: "order", entityId: o.id, ip, meta: { status: updated.status } });
      }
      return { delivery: presentDelivery(updated, o) };
    },
    {
      business: { can: { order: ["fulfil"] } },
      rateLimit: { max: 120, windowSec: 60, scope: "order.delivery.location" },
      params: t.Object({ id: Id }),
      body: ProgressBody,
    },
  )
  /** Public JSON tracking feed for the shareable token (no auth; token is the capability). */
  .get(
    "/v1/track/:token",
    async ({ params }) => {
      const { d, o } = await findByToken(params.token);
      const events = await db.select().from(deliveryEvent).where(eq(deliveryEvent.deliveryId, d.id)).orderBy(asc(deliveryEvent.createdAt), asc(deliveryEvent.id));
      return {
        delivery: publicDelivery(d, o),
        order: {
          code: o.code,
          status: o.status,
          partDescription: o.partSnapshot.description,
          partNumber: o.partSnapshot.partNumber,
          brand: o.partSnapshot.brand,
          quantity: o.quantity,
          unit: o.unit,
          fulfilmentMode: o.fulfilmentMode,
          expectedAt: o.expectedAt,
          deliveredAt: o.deliveredAt,
          sellerName: o.sellerSnapshot.tradeName ?? o.sellerSnapshot.legalName,
          buyerName: o.buyerSnapshot.tradeName ?? o.buyerSnapshot.legalName,
        },
        events: events.map((e) => ({ status: e.status, lat: e.lat, lng: e.lng, note: e.note, createdAt: e.createdAt })),
        trackingUrl: trackingUrl(params.token),
      };
    },
    {
      rateLimit: { max: 240, windowSec: 60, scope: "track.view" },
      params: t.Object({ token: TokenT }),
    },
  )
  /** Rider's browser page posts its geolocation / status with the capability token. */
  .post(
    "/v1/track/:token/location",
    async ({ params, body }) => {
      const { d, o } = await findByToken(params.token);
      if (o.status === "cancelled" || o.status === "completed") throw conflict("Order is closed");
      const updated = await updateDeliveryProgress(d.id, body);
      const pub = publicDelivery(updated, o);
      return { ok: true, status: updated.status, lastLocationAt: updated.lastLocationAt, distanceRemainingKm: pub.distanceRemainingKm };
    },
    {
      rateLimit: { max: 120, windowSec: 60, scope: "track.location" },
      params: t.Object({ token: TokenT }),
      body: ProgressBody,
    },
  )
  /** Tokenized public tracking page opened by the rider in a mobile browser. */
  .get(
    "/track/:token",
    async ({ params, set }) => {
      let data: { d: DeliveryRow; o: OrderRow; events: (typeof deliveryEvent.$inferSelect)[] } | null = null;
      try {
        const found = await findByToken(params.token);
        const events = await db
          .select()
          .from(deliveryEvent)
          .where(eq(deliveryEvent.deliveryId, found.d.id))
          .orderBy(asc(deliveryEvent.createdAt), asc(deliveryEvent.id));
        data = { ...found, events };
      } catch {
        set.status = 404;
      }
      set.headers["content-type"] = "text/html; charset=utf-8";
      set.headers["permissions-policy"] = "geolocation=(self)";
      return trackingPage(params.token, data);
    },
    { params: t.Object({ token: TokenT }) },
  );
