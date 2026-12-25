# AI endpoints and Smart Match routing

Server-side AI uses Google Gemini (`generateContent`) with the API key kept on the
backend only. The app never sees the key; it calls our REST endpoints and falls
back to manual entry when the server answers `503 AI_UNAVAILABLE`.

Configuration (`backend/src/config/env.ts` → `env.ai`):

| Variable               | Purpose                                              | Default                                               |
| ---------------------- | ---------------------------------------------------- | ----------------------------------------------------- |
| `GEMINI_API_KEY`       | API key (also used for embeddings)                   | required for AI endpoints                             |
| `GEMINI_MODEL`         | Model name                                           | `gemini-3.7-flash`                                    |
| `GEMINI_API_BASE_URL`  | Override for tests / proxies                         | `https://generativelanguage.googleapis.com/v1beta`    |
| `AI_TIMEOUT_MS`        | Server-side request timeout                          | `25000`                                               |

All AI helpers live in `backend/src/lib/ai.ts`, routes in `backend/src/modules/ai.ts`.

## `POST /v1/ai/request-draft` (Snap and Speak — V2)

Request body: `{ imageMediaId?: Id, audioMediaId?: Id }` — at least one, both must
be media assets uploaded by the active business with purpose `request_image` /
`request_audio`. The server fetches the bytes (signed URL for private audio) and
sends them as inline multimodal parts to Gemini with a JSON response schema.

Response (`200`):

```json
{
  "draft": {
    "title": "Deep groove ball bearing",
    "rawPartNumber": "6205-2RS",
    "brandText": "SKF",
    "size": "25×52×15 mm",
    "quantity": 2,
    "urgency": "line_down",
    "description": "Conveyor drive bearing",
    "transcript": "मुझे SKF 6205 bearing दो पीस चाहिए",
    "uncertain": ["size"],
    "followUpQuestion": "The size isn't clear. Add a closer photo of the markings or type the dimensions."
  },
  "provider": "gemini"
}
```

The server normalises the model output to this fixed shape (`normalizeRequestDraft`):
quantities clamp to `1..100000`, urgency defaults to `urgent`, `uncertain` is
filtered to known field keys (`title`, `partNumber`, `brand`, `size`, `quantity`,
`urgency`) and a follow-up question is always supplied when something important
is unclear. Rate limit: 20 calls/hour per business.

The app (`app/src/app/(tabs)/request.tsx`) shows an "Analysing…" state, then an
editable draft summary with uncertain fields marked and the follow-up prompt, and
keeps the normal manual form active underneath. A 32 s client timeout and any
503/4xx error show a notice and leave the manual form ready.

## `POST /v1/ai/inventory-parse` (Smart intake — V3)

Request body: `{ lines: { text: string }[] }` (1–200 OCR lines, each ≤300 chars).
Gemini maps register/invoice lines to stock rows:

```json
{
  "items": [
    { "title": "SKF bearing 6205", "rawPartNumber": "6205-2RS", "brandText": "SKF", "quantity": 5, "unitPricePaise": 31050 }
  ],
  "provider": "gemini"
}
```

Prices are converted from rupees to paise (`null` when absent); header/garbage
lines are dropped. Requires `inventory:create`. Rate limit: 40 calls/hour.
The OCR screen (`app/src/app/ocr.tsx`) uses these rows in inventory mode and
falls back to the local heuristic parser (`app/src/lib/inventory-parse.ts`) when
the AI call fails or times out.

## Smart Match alert waves (V3)

`backend/src/modules/requests.ts` routes requests in waves instead of blasting
every supplier at once:

1. **Wave 1** (`broadcast` on `POST /v1/requests`): alerts the **five best**
   suppliers. Ranking is stock matches by match score, then category/brand
   dealers and nearby suppliers by distance. Each row in `request_recipient`
   records its `wave` (default `1`).
2. **Auto-widen** (`sweeper.ts` → `autoWiden`): requests that are still open with
   `quotesCount = 0` get the next wave (up to 10 suppliers) after an
   urgency-specific wait:

   | Urgency     | Wait after last wave |
   | ----------- | -------------------- |
   | `line_down` | 10 minutes           |
   | `urgent`    | 30 minutes           |
   | `planned`   | 2 hours              |

   Each auto-widen also stretches `searchRadiusKm` (`+5 km` or `×1.5`, capped at
   150 km). Tracking columns on `part_request`: `waveCount` (default 1),
   `lastWaveAt`. Auto-widen stops at wave 4 (`MAX_AUTO_WAVES`).
3. **Manual widen** (`POST /v1/requests/:id/widen`): increases the radius and
   immediately alerts the next wave (up to 20 new suppliers) in that radius.

Businesses in [private mode](./private-mode.md) that match are asked in the same wave, on top of the
numbers above, and are left out of `recipientsCount` so the buyer can't detect them.

### Match score

`backend/src/lib/matching.ts` ranks stock matches with:

```
score = 0.50·text + 0.20·distance + 0.10·freshness + 0.10·trust + 0.10·speed
```

`speed` uses the supplier's `median_response_minutes` (recomputed from the last
90 days of quotes every hour by the sweeper):

```
speed = 1 / (1 + median_response_minutes / 30)   (0.5 when no history yet)
```
