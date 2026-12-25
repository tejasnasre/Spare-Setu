# Private mode: trading with a rival without being named

**Problem.** The factory that has the part is often a competitor of the factory that needs it. It won't show its stock or its name, so the part stays invisible and the line stays down.

**Who it's for.** Factory owners with idle spares and rivals next door. On by default for factories. Dealers and repair shops want to be found, so for them it is off. The switch is in Account → Private mode.

**Idea: ask, don't list.** Blurring the name on a public listing isn't enough. The stock itself, the distance and the photo link all point back to the factory. So private stock is never listed at all. When someone posts a request we check it silently and ask the factory. It decides each time.

## Who sees whom, and when

| Moment | Seller sees of the buyer | Buyer sees of the seller |
|---|---|---|
| Request posted | "Verified buyer" | nothing, not even that there was a match |
| Offer sent | "Verified buyer" | price, condition, time, "Verified by Spare Setu" |
| Buyer accepts | **name, address, phone** | still hidden |
| Seller confirms | everything | **name, address, phone** |
| Seller declines | everything | never named; the buyer's other offers reopen |

The buyer is named first on purpose. If accepting revealed the seller, a rival could accept, read the name and cancel. Names can't stay hidden past this point: a GST tax invoice must carry the name, address and GSTIN of both sides ([CBIC invoice rules](https://cbic-gst.gov.in/gst-invoice-rules.html)).

## Indirect leaks we closed

- **Location:** no distance is shown. For matching, a private business is placed at the centre of a ~5 km grid cell, so asking from many places can't pinpoint it.
- **Alert count:** private factories are asked on top of the normal wave and never counted.
- **Small areas:** type, rating and order count are hidden too. With 10 to 15 factories, "factory, 4.5 stars" is a name.
- **Ids and links:** no organisation, user or stock ids. Upload folders are random. Request photos are private files, and GPS data is removed.
- **Free text:** offers, chat and reasons are refused if they contain the business's own name, phone, email, GSTIN or address.
- **AI:** private stock is not sent to the embedding provider.

Hidden data is missing from the API response. The app has nothing to un-blur.

Rules: `backend/src/lib/privacy.ts`. Tests: `backend/tests/private-mode.test.ts` search the raw text of every response the other side can get.

## Limits

- If only one factory nearby runs a certain machine, an offer for its part hints at who it is. The factory can ignore such requests.
- Voice notes and what is visible in a photo can't be checked automatically. The app warns about it.
- A seller learns the buyer's name before deciding, so it could fish for names and decline. Declines are counted per business (`orders_cancelled_by_self`) for staff.
- Spare Setu staff can always see both sides, for disputes and fraud.
