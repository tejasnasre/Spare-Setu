# Delivery rider booking and live tracking

Sellers can book a delivery rider on a delivery order and both parties can track
the rider live. The rider does not need the app or an account: the booking
creates a shareable, tokenized tracking page that opens in a phone browser and
shares the browser's geolocation.

## Data model

Migration `0010_goofy_power_pack.sql` adds:

- `order_delivery` — one row per order (`order_id` unique): rider name, phone,
  vehicle number, `tracking_token`, pickup/drop labels and coordinates, latest
  rider location (`current_lat`/`current_lng`/`last_location_at`/`location_note`),
  `booked_by_user_id`, and start/delivered/cancelled timestamps.
- `delivery_event` — status timeline per delivery (`booked`, `picked_up`,
  `in_transit`, `delivered`, `cancelled`) with optional lat/lng and note.
- `delivery_status` enum: `booked`, `picked_up`, `in_transit`, `delivered`,
  `cancelled`.

The tracking token is a random 128-bit URL-safe hex string. The public tracking
URL is `${BETTER_AUTH_URL}/track/${token}`, so `BETTER_AUTH_URL` must be the
phone-reachable API origin (for example the LAN IP in development, the public
HTTPS API origin in production).

## Flow

1. Seller confirms the order (`placed → confirmed`).
2. Seller books a rider with name, Indian mobile number and optional vehicle
   number. The first booking moves the order `confirmed → out_for_delivery`.
   A cancelled delivery can be re-booked; that resets it to `booked` with a new
   token.
3. The rider opens `/track/:token` on their phone and taps **Share my live
   location**. While the page is open the browser reports geolocation about
   every 10 seconds (throttled) to the tokenized endpoint. The rider can also
   mark **Picked up** / **On the way** from the same page.
4. The buyer and seller see the rider, live location, remaining distance to the
   drop, a Google Maps link, and the timeline on the order detail screen. Seller
   can also push the current phone location, update delivery status, or change
   the rider. The screen refreshes automatically every 15 seconds while the
   delivery is active.
5. Seller marks the order `delivered` with the buyer's 6-digit handover code;
   that closes the delivery as `delivered` and appends a `delivery_event`. A
   cancelled order likewise closes the delivery as `cancelled`. The buyer then
   confirms receipt (`completed`).

Delivery statuses only move forward (`booked → picked_up → in_transit →
delivered`); `cancelled` is only set through the order transition sync. Once a
delivery is `delivered` or `cancelled`, location/status updates return `409`.

## API

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /v1/orders/:id/delivery` | Business, seller side, `order:fulfil` | Book or update the rider (`riderName`, `riderPhone`, optional `vehicleNumber`). Returns `201` on first booking, `200` on update, with `{ delivery, orderStatus }`. Delivery orders only; requires order status `confirmed` or `out_for_delivery`. |
| `POST /v1/orders/:id/delivery/location` | Business, seller side, `order:fulfil` | Push `{ lat?, lng?, status?: "picked_up" \| "in_transit", note? }`. Sending both lat and lng records a location ping; sending a forward `status` appends a timeline event and notifies the buyer. |
| `GET /v1/orders/:id` | Buyer or seller org | Adds `delivery: { ...rider fields, currentLat/Lng, lastLocationAt, distanceRemainingKm, trackingToken, trackingUrl }` (or `null`). |
| `GET /v1/track/:token` | Public capability URL | JSON feed for the shared tracking link: delivery view without internal IDs/token, order summary (code, status, part, parties), timeline events, `trackingUrl`. |
| `POST /v1/track/:token/location` | Public capability URL | Same body as the seller location endpoint; used by the rider browser page. Rejects closed orders. |
| `GET /track/:token` | Public capability URL | Mobile-friendly HTML tracking page rendered server-side with a light client script: geolocation watch, status buttons, timeline auto-refresh, Maps link. Returns `404` HTML for unknown tokens. |

Distance remaining is great-circle (haversine) from the latest rider location to
the drop coordinates (`order_delivery.drop_lat/lng`, falling back to the
order's `deliveryLat/Lng`), rounded to 0.1 km, and `null` until a location is
pinged.

Rate limits: booking 30 per 10 min, seller location 120 per min, public view
240 per min per IP, public location 120 per min per IP.

## Privacy and headers

- The tracking token is a bearer capability: anyone with the link can see the
  rider's name/phone, order summary, drop label and live location. Share it only
  with the rider and buyer. Public responses omit organization IDs, user IDs and
  the token itself.
- `backend/src/plugins/http.ts` keeps `Permissions-Policy: camera=(),
  microphone=(), geolocation=()` everywhere except `/track/*`, where it allows
  `geolocation=(self)` so the rider page can ask for location in-browser.
- The rider page only shares location while open; it has no background tracking.

## App UI

`app/src/app/orders/[id].tsx`:

- Seller order lifecycle actions: confirm order, mark ready for pickup, mark
  delivered (6-digit handover code dialog), and buyer confirm received.
- **Delivery rider** card for delivery orders: empty state with **Book rider**
  for the seller; booking dialog (name, phone, vehicle) with error feedback;
  rider details + call button; live location status, distance to drop, **Open in
  Maps**, **Share tracking link**, **Rider tracking page**; seller controls
  **Share location from this phone** (foreground permission via
  `app/src/lib/location.ts`), **Mark picked up**, **On the way**, and **Change
  rider**.
- Order detail polls every 15 seconds while a delivery is active or the order
  is `out_for_delivery`.
- Copy is translated in English, Hindi and Marathi (`delivery.*` keys).

## Tests

- `backend/tests/delivery.test.ts` — token generation/URLs, party vs public
  projections (no internal IDs/token leak), distance calculation and null until
  a ping.
- `backend/tests/e2e.test.ts` — full flow: buyer/seller permissions, booking
  moves order to `out_for_delivery`, tokenized JSON and HTML pages render, rider
  and seller location/status pings update timeline and distance, closing the
  order closes the delivery, closed link rejects updates with `409`.
- Verified on a fresh temporary database (`22 pass / 0 fail`) plus `bun check`
  and `bun test` in `backend/`; `bun run typecheck` and `bun run lint` in `app/`.
