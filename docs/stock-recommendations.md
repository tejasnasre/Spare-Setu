# Stock recommendations

Answers the pitch-slide question **"which spares should a factory keep in stock?"**
with a transparent, rule-based score (no ML). Every suggestion explains itself
with the demand and sales signals behind it.

## How it is scored

Inputs for a business:

1. **Nearby demand (last 90 days):** non-cancelled `part_request` rows within a
   radius derived from the business profile's `deliveryRadiusKm` (clamped to
   25–100 km), including the business's own requests for parts it consumes.
2. **Sales history (last 180 days):** non-cancelled orders where the business is
   the seller, keyed by `partSnapshot` (normalised part number first, then
   normalised title).
3. **Current stock:** active inventory listings and their available quantity
   (`quantity - reservedQuantity`). Archived listings do not count as stock.

```
score = demand points + sales points + stock-gap bonus

demand per request = urgency (line_down 3, urgent 2, planned 1)
                     × 1.5 if quotesCount == 0 (nobody offered)
                     + 1 if the request expired
sales points       = min(units sold, 20) + 0.5 × min(orders, 10)
gap bonus          = 4 if not listed, 3 if out of stock, 2 if low stock (≤ 2 available)
```

Suggested stock target:

```
suggestedQuantity = clamp(ceil(1.5 × (requested units in 90d / 3
                                       + units sold in 180d / 6)), 1, 50)
gapQuantity       = suggestedQuantity − availableQuantity
```

Candidates are the union of parts with demand or sales. Parts that already have
`suggestedQuantity` or more available are omitted. Results are sorted by score,
then requests count, units sold and key, and limited to the requested `limit`
(default 10, max 30).

Each recommendation includes `listingStatus` (`none`, `out_of_stock`, `low`,
`in_stock`), `source` (`nearby_demand`, `sales_history`, `demand_and_sales`),
`inventoryItemId` when a listing already exists (for restocking), and a `signals`
block with the raw counts used (`requestsLast90d`, `ownRequestsLast90d`,
`lineDownRequests`, `unmetRequests`, `requestedQuantity`, `ordersLast180d`,
`unitsSoldLast180d`).

## API

`GET /v1/inventory/recommendations?limit=10`

- Requires a signed-in business member with `inventory:read` (same permission as
  viewing stock), rate limit 60/min per business.
- Response: `{ generatedAt, radiusKm, demandWindowDays: 90, salesWindowDays: 180, items }`.
- Implemented in `backend/src/lib/recommendations.ts` and registered in
  `backend/src/modules/inventory.ts`.

## App

- **My stock** shows a compact suggestions card (`StockRecommendationsSummary`)
  when there is at least one suggestion; tapping opens `/inventory/recommendations`.
- `/inventory/recommendations` lists suggestion cards with source/stock badges,
  plain-language reasons for each signal, suggested quantity, availability and
  gap notes, and an action:
  - **Not listed:** **Add N to stock** opens `/inventory/new` prefilled with the
    title, part number, brand, unit and gap quantity.
  - **Sold out / low stock:** **Restock item** opens the existing inventory item
    to adjust its quantity.
- Translations exist in `en`, `hi` and `mr`. The screen also displays the radius
  and time windows used so the scoring is never a black box.

## Tests

- `backend/tests/recommendations.test.ts` — pure scoring tests: part key
  normalisation, radius clamping, unmet line-down demand, skipping covered
  stock, low-stock gap with reserved quantity, sales-history restock, combined
  demand + sales, ignored cancelled/archived rows, sorting and limit.
- `backend/tests/e2e.test.ts` — real-DB flow: a nearby line-down request appears
  as a recommendation, own requests are counted for the buyer, adding enough
  stock clears the suggestion, and unauthenticated calls are rejected.
