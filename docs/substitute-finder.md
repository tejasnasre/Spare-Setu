# Substitute Finder (V4)

Bearing substitutes are matched by **deterministic rules**, not by an LLM. The
hand-checked table and dimension/seal rules live in
`backend/src/lib/bearings.ts`; AI is used only to write a plain-language
explanation of a result the rules have already verified.

## Bearing table

`BEARING_TABLE` lists the most common deep-groove ball bearings from the SKF /
FAG general catalogues (ISO 15 boundary dimensions):

| Series | Covered | Example |
| --- | --- | --- |
| 6000 (extra-light) | 6000–6010 | 6005 = 25 × 47 × 12 mm |
| 6200 (light) | 6200–6212 | 6205 = 25 × 52 × 15 mm |
| 6300 (medium) | 6300–6310 | 6305 = 25 × 62 × 17 mm |

Each entry stores bore × outer diameter × width in millimetres. Extend the
table **by hand from a manufacturer catalogue** — never guess dimensions.
Part numbers are parsed into a designation plus a normalized seal family:

- `2RS` — rubber sealed (`2RS`, `2RSH`, `2RSR`, `DDU`, `LLU`, `LL`…)
- `ZZ` — metal shielded (`ZZ`, `2Z`, `Z`…)
- `open` — no suffix

## Rule matching

A candidate is a verified substitute only when **all** of these hold:

1. Bore, outer diameter and width match the requested bearing **exactly**.
2. The seal substitution is allowed:

| Requested | Candidate | Allowed | Note |
| --- | --- | --- | --- |
| 2RS | 2RS | yes (exact) | — |
| ZZ | ZZ | yes (exact) | — |
| open | 2RS | yes (upgrade) | better protection |
| open | ZZ | yes (upgrade) | — |
| 2RS | ZZ | yes with warning | check dust/water exposure |
| ZZ | 2RS | yes | better dust/water protection |
| any sealed | open | **no** | open has no seal |

Candidates are collected from:

- catalog cross-references and aliases (`part` / `part_alias`) for the requested
  part number, e.g. FAG `6205-2RSR` → SKF `6205-2RSH`;
- catalog parts with identical `specs.boreMm / odMm / widthMm`;
- table seal variants of the same designation (e.g. `6205-2RS` → `6205-ZZ`);
- any other table designation with identical boundary dimensions.

Each alternative is then enriched with nearby in-stock sellers via the Smart
Match `findStock` search, and the result includes whether the exact requested
part is in stock nearby.

## API

### `GET /v1/requests/:id/substitutes`

Buyer only (`request:read`). Returns:

```jsonc
{
  "found": true,
  "requested": {
    "partNumber": "6205-2RSR", "designation": "6205", "series": "6200",
    "boreMm": 25, "odMm": 52, "widthMm": 15, "seal": "2RS",
    "exactInStockNearby": true
  },
  "alternatives": [{
    "partNumber": "6205-2RSH", "brand": "SKF", "matchType": "catalog_cross_reference",
    "verified": true,
    "comparison": {
      "boreMm": { "requested": 25, "candidate": 25, "matches": true },
      "odMm": { "requested": 52, "candidate": 52, "matches": true },
      "widthMm": { "requested": 15, "candidate": 15, "matches": true },
      "seal": { "requested": "2RS", "candidate": "2RS", "matches": true, "compatible": true, "note": "…" }
    },
    "why": ["Inner diameter matches: 25 mm", "…"],
    "warning": null,
    "stockCount": 1,
    "stock": [{ "sellerName": "…", "available": 5, "unitPricePaise": 45000, "distanceKm": 1.2 }]
  }],
  "disclaimer": "Dimensions are checked against a hand-checked bearing table. …"
}
```

`found` is `false` with no alternatives when the request is not a bearing in
the table.

### `POST /v1/substitutes/explain`

Body: `{ requestId, partNumber }`. The requested part must be one of the
verified alternatives returned by the rule engine. Server-side Gemini
(`explainBearingSubstitute` in `backend/src/lib/ai.ts`) is asked only to explain
the given facts; it is told never to invent dimensions or brands and never to
give a final safety verdict. If AI is slow or unavailable the endpoint returns
`503 AI_UNAVAILABLE` and the app keeps showing the rule comparison card.

## Technician approval before ordering

A quote needs technician approval when:

- the supplier flags it as an equivalent part (`quote.isEquivalent`), or
- the rule engine sees that the quoted bearing's designation or seal differs
  from the requested bearing.

`evaluateQuoteSubstitute()` computes `requiresApproval`, the dimension/seal
`comparison`, `verified`, `why` and `warning` for every quote shown to the
buyer. The same check runs again inside `acceptQuote()`.

- Approval endpoint: `POST /v1/quotes/:id/approve-substitute` with optional
  `{ note }`. Requires the `purchase:approve_substitute` permission, granted to
  `maintenance` (shop-floor technician), `owner` and `admin`.
- Recorded on the quote: `substituteApprovedByUserId`,
  `substituteApprovedByName`, `substituteApproverRole`, `substituteApprovedAt`,
  `substituteApprovalNote`.
- `POST /v1/quotes/:id/accept` returns `409 TECHNICIAN_APPROVAL_REQUIRED` until
  the substitute is approved. On acceptance the approval is copied into the
  immutable order record `order.substituteApproval` (name, role, user id, time,
  note), shown on the order screen.
- Migration `backend/drizzle/0009_purple_malcolm_colcord.sql` adds those
  columns to `quote` and `order`.

## App UI

- **Request detail (buyer):** `SubstituteFinderCard` shows required dimensions
  and seal, verified alternatives, a required-vs-substitute comparison table
  (inner diameter, outer diameter, width, seal), why-it-matches seal copy,
  warnings, nearby stock and an optional "Explain with AI" button.
- **Offer cards:** substitute quotes show a warning, the comparison table, the
  approval button for technicians/owners/admins, or the recorded approver line,
  and the accept button stays disabled until approval.
- **Approval dialog:** warning text, comparison table, optional technician note
  and "Approve substitute" button.
- **Order detail:** shows the recorded substitute approver and note.
- Translations exist in English, Hindi and Marathi (`substitutes.*` keys).

## Verification

- Rule/table unit tests: `backend/tests/bearings.test.ts`.
- AI explanation mocked-provider test: `backend/tests/ai.test.ts`.
- E2E (fresh Postgres): request `6205-2RSR` returns verified `6205-2RSH` and
  `6205-ZZ` alternatives; equivalent quote is blocked with
  `TECHNICIAN_APPROVAL_REQUIRED`, approved by a maintenance-role user, then
  accepted with the approval snapshot on the order (`backend/tests/e2e.test.ts`).
