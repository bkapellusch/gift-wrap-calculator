# Product lookup research

Researched 2026-12-22 from the providers' public documentation, then checked against
the live Brickset API with a real key. Documentation pages were read through automated
summaries, so exact wording is **unverified** unless a section says it was tested.

Scope is LEGO set numbers only. Research on general barcode (UPC/EAN) lookup was
removed on 2026-12-22 when that work was put on hold; it is still in git history
(commit `f7118d6`) if it is needed later.

## Summary

- **Brickset** supplies real retail-box dimensions for LEGO sets. Looking up a set by
  number works end to end (see "Verified" below).
- **BrickLink** and **Rebrickable** could not be assessed. BrickLink's packing
  dimensions are reportedly not in its API.
- Lookup is a convenience that prefills manual entry, never a dependency.

## Brickset (API v3)

- Docs: <https://brickset.com/article/52664/api-version-3-documentation>
- Endpoint: `https://brickset.com/api/v3.asmx/getSets`, GET or POST, JSON response.
- **Key required.** Request at <https://brickset.com/tools/webservices/requestkey>.
  Individual keys start at 100 calls a day, and Brickset says quota increases are not
  being accepted at the moment. Whether the limit counts all calls or only `getSets` is
  inconsistent in the docs.
- **Terms** (from the key email): for complementary apps and educational or personal
  use, not competitors or look-alikes; keys can be revoked for misuse; contact Brickset
  to lift the daily cap for widespread use. Caching, commercial use and attribution are
  **not stated**.
- **Lookup:** `setNumber` in `{number}-{variant}` form, for example `75192-1`.
- **Fields of interest** on each set:
  - `dimensions`: `height`, `width`, `depth`. This is the retail box. In a real response
    there was no `weight`.
  - `modelDimensions`: the built model, not the box. Do not use.

## BrickLink

- API page (<https://www.bricklink.com/v3/api.page>) returned almost no content to the
  fetcher, so access rules, fees, fields and limits are **not assessed**.
- A BrickLink forum thread
  (<https://studio.bricklink.com/messageThread.asp?ID=316964>) reports the "Get item"
  method returns only stud dimensions, while the catalog website shows a packing
  dimension that may require scraping. Unconfirmed. Do not scrape.

## Rebrickable

- API docs (<https://rebrickable.com/api/v3/docs/>) returned HTTP 402 to the fetcher.
  Not assessed. Box dimensions are unlikely to be offered.

## Verified with a real key (2026-12-22)

- A real `getSets` response for set 75192-1 (via a browser) returned
  `dimensions: { height: 46.0, width: 53.3, depth: 38.5 }`. `modelDimensions` was
  `21.0 / 84.0 / 56.0`, which matches the description text (21 cm high, 84 cm long,
  56 cm wide), so the model values are centimeters.
- **Units of `dimensions` are very likely centimeters**: 46 inches would be 117 cm, far
  larger than any LEGO box, and the model values in the same payload are metric. This is
  an inference, not a measurement. Confirm against a physical box before trusting it
  beyond "medium" confidence.
- **Browsers cannot call Brickset directly.** Brickset sends no CORS headers (confirmed
  from a plain Node request, which got HTTP 200 with no `Access-Control-Allow-Origin`),
  so the browser refuses to show the reply to the page.
- **Cloudflare blocks `curl`.** Two `curl` calls (POST and GET) from a developer machine
  returned HTTP 403 with a Cloudflare block page, while a plain Node `fetch` from the
  same machine succeeded. Do not try to disguise requests to get past a block.
- **Local server endpoint.** `server/bricksetProxy.ts` forwards one validated set number
  per request, reads the key from `BRICKSET_API_KEY` in `.env.local`, and never returns
  it. It is served by the Vite dev and preview servers only. Verified end to end: set
  75192-1 returned box size 46.0 / 53.3 / 38.5.

## UPCitemdb (barcodes, checked 2026-12-23)

Read from the docs (getting-started, responses, plan, api-rate-limits pages under
<https://www.upcitemdb.com/wp/docs/main/development/>, and the terms at
<https://devs.upcitemdb.com/termsofservice>), then checked with three real calls.

- **Free plan, no key or sign-up:** `GET https://api.upcitemdb.com/prod/trial/lookup?upc=<code>`.
  Limits are per IP address: 100 requests a day, a burst of 6 lookups a minute, and
  1 request every 10 seconds sustained. The live `X-RateLimit-Limit` header said 100.
  Paid plans (DEV, PRO) use `/prod/v1/` with `user_key` and `key_type: 3scale` headers;
  prices were not on any page that could be read.
- **Errors** come back as `{ code, message }`: `NOT_FOUND` (404), `INVALID_UPC` and
  `INVALID_QUERY` (400), `EXCEED_LIMIT` and `TOO_FAST` (429), `SERVER_ERR` (50x). The docs
  say to back off after `TOO_FAST`, or the block gets longer.
- **Browsers cannot call it directly.** The live reply's `Access-Control-Allow-Origin`
  is `https://www.upcitemdb.com` only. So, like Brickset, lookups go through the app's
  server (`server/upcitemdbProxy.ts`).
- **`dimension` is free text** from shop listings, and is not described in the docs (its
  description is a copy of `model`'s). Live values: `"8 X 1X 1 inches"` (a paring knife)
  and `"7.5 X 5 X 2 inches"` (a guitar hanger). A LEGO set (75526, UPC 673419266635) came
  back with an empty `dimension`. There is no telling whether a size is the item or its
  box, so it is treated as "low" confidence and only read when it is exactly three
  numbers in one unit. `weight` is free text too ("0.1 Pounds", "4.25 lbs") and unused.
- **Terms:** the docs say nothing about caching, attribution or personal use. The terms
  license use "solely for Customer's operations", allow blocking an IP address without
  notice, and promise nothing about accuracy. Caching each result locally keeps use far
  below the daily limit.

## Implications

1. Lookups go through a server (today the Vite dev or preview server). A static website
   would need its own server endpoint, and Brickset may treat a hosted server
   differently from a developer machine (Cloudflare). Ask Brickset before relying on
   that.
2. Cache every verified lookup; the daily limit is small.
3. Manual entry stays primary. Lookup prefills; the user confirms or corrects. Source
   and confidence are recorded per dimension, and Brickset sizes stay "medium"
   confidence until a person checks them against the box.
4. Keep the key out of source control and out of browser code (`.env.local` is
   git-ignored; `.env.example` is the template).

## Still to verify

- Measure a physical box for a looked-up set to confirm the units of `dimensions`.
- Look up a few boxed gifts by barcode and measure them, to see how often UPCitemdb's
  `dimension` is the box rather than the item, and whether other formats turn up.
- Read BrickLink's API documentation in a browser to confirm whether packing dimensions
  are exposed.
