# Live Retailer Catalog — Design

## Problem

Surface Advisor currently ships with a fully hardcoded product catalog (`src/data/products.js`, `src/data/bundles.js`) scoped to Microsoft Surface devices only. Product existence, specs, images, and price are all static and require code changes to update. The goal is to replace this with a live, real-time laptop/computing-device catalog pulled from a real Australian electronics retailer, so the catalog reflects actual current inventory and pricing without hardcoding.

This also broadens the app's scope from "Microsoft Surface advisor" to a general laptop/computing-device advisor.

## Retailer scope: JB Hi-Fi only (revised from original 3-retailer plan)

The original goal was to source data from JB Hi-Fi, Bing Lee, and Harvey Norman (Jaycar was considered and dropped early for not carrying comparable products). Live reconnaissance against all three sites found:

- **JB Hi-Fi** (Shopify-based): exposes a public, unauthenticated JSON API (`https://www.jbhifi.com.au/collections/{handle}/products.json`) returning real structured product data — no bot protection encountered on any request.
- **Bing Lee**: blocks essentially every path except the bare homepage with a 403, including search, category browsing, and product pages — confirmed even with realistic browser headers, session cookies, and a referer header. Consistent with active bot-management (WAF-style) protection.
- **Harvey Norman**: returns a bot-detection interstitial ("Pardon Our Interruption") on search pages instead of results, consistent with Akamai/PerimeterX-style protection.

Getting past Bing Lee's or Harvey Norman's protection reliably would require headless-browser stealth techniques and likely proxy rotation — significant added complexity, materially higher latency/cost, no guarantee of success, and a much more clearly ToS-violating posture than fetching a public JSON endpoint. That trade-off was rejected.

**Decision: this feature ships against JB Hi-Fi only.** Multi-retailer comparison is out of scope for this design; it can be revisited later if a real API or paid product-data aggregator becomes available for the other retailers.

## Data source: JB Hi-Fi public products.json API

No scraping (HTML parsing) is required. JB Hi-Fi's storefront (Shopify) exposes collections as JSON:

```
GET https://www.jbhifi.com.au/collections/computers-tablets/products.json?limit=250&page=N
```

Confirmed live response shape (relevant fields only):

```json
{
  "products": [
    {
      "title": "Microsoft Surface Laptop 13.8-inch Snapdragon X2 Elite 512GB/16GB Black (8th Edition)",
      "handle": "microsoft-surface-laptop-13-8-inch-snapdragon-x2-elite-512gb-16gb-black-8th-edition",
      "vendor": "MICROSOFT",
      "product_type": "COMPUTERS",
      "tags": ["Brand:Microsoft", "InStock"],
      "body_html": "<p>...marketing description with prose spec mentions...</p>",
      "variants": [{ "price": "2399.00", "available": true }],
      "images": [{ "src": "https://cdn.shopify.com/s/files/.../image.jpg" }]
    }
  ]
}
```

Notes from reconnaissance:
- `computers-tablets` is the correct collection handle (confirmed non-empty; `laptops`, `computers`, `notebooks` do not exist as collection handles on this store).
- The collection includes tablets, Chromebooks, and desktops alongside laptops — filtering by title keywords (`laptop`, `notebook`, `chromebook`, `2-in-1`) is needed to scope to laptop-class devices.
- `product_type` is a flat `"COMPUTERS"` for everything in this collection — not useful for sub-filtering.
- `tags` includes `Brand:{Name}` and stock status (`InStock`) — usable directly, no parsing of separate detail pages needed for these.
- `body_html` contains free-text marketing prose (not a spec table). Structured spec extraction (CPU, RAM, storage, display size) is done via regex against the **product title**, which reliably follows a `{Brand} {Model} {size}-inch {CPU} {storage}GB/{ram}GB {color}` style pattern in JB Hi-Fi's titles, falling back to leaving a spec field absent if the pattern doesn't match. No second HTTP request per product is needed — everything comes from the one collection JSON response. This replaces the original design's separate "fetch each product's detail page" step, which is unnecessary for this data source.
- The store paginates via `?page=N`; `limit=250` is the max page size Shopify's storefront JSON API allows.

**Known risk (accepted, not resolved by this design):** this is a public but undocumented/unofficial endpoint; JB Hi-Fi could change collection handles, disable the endpoint, or restructure titles without notice, breaking parsing. This is a real risk of building against an unofficial data source, accepted because no official API exists and this endpoint has proven reliable and low-risk (server-rendered JSON, no bot protection) in reconnaissance.

## Architecture

New server-side modules, following the existing Vercel serverless-function convention already used by `api/recommend.js`:

```
api/
  lib/
    jbhifi.js           — fetchLaptops(page) + parseSpecsFromTitle(title): talks to
                           JB Hi-Fi's products.json API and does title-based spec parsing
    normalize.js         — maps a raw JB Hi-Fi product into the common Product shape
    cache.js              — get/set against Vercel KV (Upstash Redis)
  search-products.js      — new endpoint: query/filters in, cached product list out
  recommend.js            — updated to call the same search-products logic instead of
                             filtering the local hardcoded `products` array
```

The frontend catalog/compare views and the existing `AiAdvisor` chat both end up sourcing product data through this same server-side path. No scraping logic is exposed to the browser.

## Data flow per search

1. Frontend sends a query (search term + filters) to `/api/search-products`.
2. Endpoint builds a cache key from the normalized query and checks Vercel KV.
   - **Cache hit:** return cached results immediately.
   - **Cache miss:** fetch JB Hi-Fi's `computers-tablets` collection JSON (paginating as needed, capped at a fixed number of pages per request to bound latency), filter to laptop-class titles, and parse specs from each title.
3. `normalize.js` maps each result into the common `Product` shape:
   ```
   {
     id,            // JB Hi-Fi product handle
     name,          // title
     price,         // variants[0].price, parsed to a number
     image,         // images[0].src
     url,           // https://www.jbhifi.com.au/products/{handle}
     retailer,      // "JB Hi-Fi"
     brand,         // vendor
     inStock,       // "InStock" tag present
     specs: {       // fields present only if the title-parse regex matched
       proc, ram, stor, disp
     }
   }
   ```
4. The normalized list is cached in Vercel KV with a TTL (6–12h), then returned to the caller.
5. If the JB Hi-Fi fetch fails or times out, the endpoint returns an empty result set with an error flag rather than throwing — the frontend shows an empty/error state rather than crashing.

## Frontend changes

- Catalog/compare views switch from `import products from './data/products.js'` to fetching `/api/search-products`, with loading and empty/error states added.
- `filterOptions.js` stays, but filters degrade gracefully: brand, price, and in-stock filters always work (sourced directly from the listing); spec-based filters (RAM/CPU/storage/display) only apply to products where the title-parse regex actually matched. Weight and battery life are dropped as filter/display fields entirely — JB Hi-Fi's listing data has no reliable source for them without a per-product detail-page fetch, which this design deliberately avoids (see Data source section).
- `src/data/products.js` and `src/data/bundles.js` (Surface-specific static data) are retired once the dynamic catalog is live.
- `AiAdvisor.jsx`'s UI and its POST to `/api/recommend` are unchanged; only what `api/recommend.js` does server-side changes (it now searches live JB Hi-Fi data instead of filtering a local array).
- Every product card/detail view displays the retailer name ("JB Hi-Fi") and links out to the real product URL, since there's now only one data source and users should be able to verify/purchase.

## Caching infra

Vercel KV (Upstash Redis), provisioned as a free-tier KV store from the Vercel dashboard and wired in via env vars (`KV_REST_API_URL` / `KV_REST_API_TOKEN`), the same pattern already used for `ANTHROPIC_API_KEY`. This gives real cross-request caching, which a plain in-memory cache cannot reliably provide across Vercel's stateless serverless invocations.

## Known risks / trade-offs

- **Unofficial endpoint:** JB Hi-Fi could change or remove the `products.json` endpoint, rename the `computers-tablets` collection, or restructure product titles without notice, breaking title-based spec parsing. No SLA exists for this endpoint since it isn't an official public API.
- **Single point of failure:** with only one data source, any JB Hi-Fi-side outage or blocking means the entire catalog goes empty. Mitigated by cache TTL (stale-but-served data isn't part of this design — see Out of scope) and a clear frontend error state.
- **Spec completeness:** title-regex parsing will miss or misparse specs for products whose titles don't follow the common pattern. Accepted — partial spec data beats none, and the UI is designed to degrade gracefully per-field.
- **Single-retailer positioning:** this is a narrower feature than originally requested (one retailer, not three). This was a direct trade-off against reliability, given the other two retailers' bot protection.

## Out of scope for this design

- Bing Lee and Harvey Norman integration (blocked by bot protection — see Retailer scope section). Revisit only if an official API or paid aggregator becomes available.
- Headless-browser scraping or anti-bot bypass techniques of any kind.
- Stale-while-revalidate or background cache warming (plain TTL cache is sufficient for v1).
- Weight and battery-life spec fields (no reliable source without per-product detail-page fetches, which are deliberately avoided).
- Stock/inventory-level accuracy guarantees beyond the `InStock`/absence-of-tag signal in the listing JSON.
