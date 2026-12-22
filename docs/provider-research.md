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
