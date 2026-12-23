# Product lookup provider research (backlog item 4.1)

Researched 2026-12-22 from the providers' public documentation. The pages were read
through automated summaries, so exact wording and some details are **unverified**.
Re-check anything marked unverified against the live pages or a real API call before
building on it.

## Summary

- Only **Brickset** looks likely to supply real retail-box dimensions, and only for LEGO.
- **UPCitemdb** has dimension and weight fields, but they are unstructured strings with
  no stated units and likely often empty.
- **BrickLink** and **Rebrickable** could not be assessed (see below). BrickLink's
  packing dimensions are reportedly not in its API.
- Lookup should be a convenience that prefills manual entry, never a dependency.

## Brickset (API v3)

- Docs: <https://brickset.com/article/52664/api-version-3-documentation>
- Endpoint: `https://brickset.com/api/v3.asmx/getSets`, GET or POST, JSON response.
- **Key required.** Request at <https://brickset.com/tools/webservices/requestkey>.
  Individual keys start at 100 calls a day. The docs say quota increases are not being
  accepted until Brickset can charge for usage. Whether the limit counts all calls or
  only `getSets` is inconsistent in the docs.
- **Restriction:** the API may not be used to build "copycat" websites. Caching,
  commercial use, attribution and browser use are **not stated**.
- The key is sent as an `apiKey` request parameter, so a browser client would expose it.
  CORS behavior is **not stated**.
- **Lookup:** `setNumber` in `{number}-{variant}` form, for example `75192-1`; also a
  text `query` over number, name, theme and subtheme. **No barcode search parameter.**
- **Fields of interest** on each set:
  - `dimensions`: `height`, `width`, `depth`, `weight` (decimals). Per Brickset's
    model-size article these come from a packaging data feed, so this is the retail
    box. **Units not stated** (sample values look like centimeters, unverified).
  - `modelDimensions`: `dimension1..3`, metric, axes unlabeled. This is the built
    model, not the box. Do not use.
  - `barcode`: `EAN` and `UPC` strings (returned, not searchable).
- Rate limit error shape: `{"status":"error","message":"API limit exceeded"}`.

## UPCitemdb

- Docs: <https://www.upcitemdb.com/wp/docs/main/development/getting-started/>
- Free tier uses `https://api.upcitemdb.com/prod/trial/lookup`: no signup, 100 lookups
  and 20 searches a day, 6 lookups a minute, 1 request per 10 seconds sustained, 2
  barcodes per request, limited per IP.
- Paid plans DEV (20,000 lookups a day) and PRO (150,000) exist. **Prices not found**
  on the pages read.
- Item fields: `ean`, `upc`, `gtin`, `title`, `description`, `brand`, `model`, `color`,
  `size`, `dimension`, `weight`, `category`, `images`, `offers`, price history.
  `dimension` and `weight` are **free-form strings with no stated units**, and the
  `dimension` description in the docs appears copy-pasted from `model`. They describe
  the item, not necessarily the retail packaging.
- Supported codes: 13-digit EAN and 12-digit UPC are shown in examples; an explicit
  list is not given.
- **CORS and caching terms: not stated.** Terms of service
  (<https://devs.upcitemdb.com/termsofservice>) were **not read** and must be checked
  before storing results.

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

## Implications for the design

1. **Add a small server-side proxy** for lookups. Reasons: the Brickset key would be
   exposed in a browser, CORS is undocumented for both providers, and UPCitemdb's free
   limit is per IP. This changes the earlier "no backend for the MVP" assumption for
   Phase 4 only; the optimizer stays client-side.
2. **Cache every verified lookup** (Brickset's 100 calls a day makes this essential).
3. **Manual entry stays primary.** Lookup prefills; the user confirms or corrects.
   Record source and confidence per dimension. Default UPCitemdb dimensions to low
   confidence.
4. **Barcode to LEGO set** is indirect: UPCitemdb for a title, extract the set number,
   then Brickset by set number. The user can also type the set number directly.

## Still to verify

- Request a Brickset key and test one real set. Confirm the units of `dimensions`
  against the box you can measure.
- Read UPCitemdb's terms of service for caching and storage rules.
- Read BrickLink's API documentation in a browser to confirm whether packing
  dimensions are exposed.

## Verified with a real key (2026-12-22)

- A key was issued by Brickset. Terms in the email: for complementary apps and
  educational or personal use, not competitors or look-alikes; keys can be revoked for
  misuse; contact Brickset to lift the daily cap for widespread use.
- A real `getSets` response for set 75192-1 (via a browser) returned
  `dimensions: { height: 46.0, width: 53.3, depth: 38.5 }` and no `weight`.
  `modelDimensions` was `21.0 / 84.0 / 56.0`, which matches the description text
  (21 cm high, 84 cm long, 56 cm wide), so the model values are centimeters.
- **Units of `dimensions` are very likely centimeters**: 46 inches would be 117 cm, far
  larger than any LEGO box, and the model values in the same payload are metric. This is
  an inference, not a measurement. Confirm against a physical box before trusting it
  beyond "medium" confidence.
- The response also returns `barcode: { EAN, UPC }`, `packagingType: "Box"`, and the
  usual set fields. Both barcodes pass the GTIN check digit test.
- **Cloudflare blocks command-line requests.** Two `curl` calls (POST and GET) to
  `https://brickset.com/api/v3.asmx/getSets` from a developer machine returned HTTP 403
  with a Cloudflare "Sorry, you have been blocked" page; the same URL worked in a
  browser. A server-side proxy may be blocked the same way. Do not try to evade the
  block. Before building the proxy, ask Brickset how servers should call the API, or
  whether the server's address can be allowed.
- The key must be kept out of source control and out of browser code (`.env.local`,
  git-ignored; `.env.example` is the template).

## Browser access and the local server (2026-12-22)

- A browser lookup from the page failed: Brickset sends no CORS headers (confirmed from a plain Node request, which got HTTP 200 with no `Access-Control-Allow-Origin`), so the browser refuses to show the reply.
- A plain Node `fetch` from this machine succeeds, while `curl` was blocked by Cloudflare. So a server on the user's own machine works without disguising the request.
- `server/bricksetProxy.ts` forwards one validated set number per request, reads the key from `BRICKSET_API_KEY` in `.env.local`, and never returns it. It is served by the Vite dev and preview servers only. Verified end to end: set 75192-1 returned box size 46.0 / 53.3 / 38.5.
- Hosting the app on a static site would need its own server endpoint, and Brickset may treat a hosted server differently from a developer machine (Cloudflare). Ask Brickset before relying on that.
