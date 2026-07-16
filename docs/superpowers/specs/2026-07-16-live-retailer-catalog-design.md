# Live Retailer Catalog — Design

## Problem

Surface Advisor currently ships with a fully hardcoded product catalog (`src/data/products.js`) scoped to Microsoft Surface devices only. Product existence, specs, images, and price are all static and require code changes to update. The goal is to replace this with a live, real-time laptop/computing-device catalog pulled from a real Australian electronics retailer, so the catalog reflects actual current inventory and pricing without hardcoding.

This also broadens the app's scope from "Microsoft Surface advisor" to a general laptop/computing-device advisor.

## Retailer scope: JB Hi-Fi only (revised from original 3-retailer plan)

The original goal was to source data from JB Hi-Fi, Bing Lee, and Harvey Norman (Jaycar was considered and dropped early for not carrying comparable products). Live reconnaissance against all three sites found:

- **JB Hi-Fi** (Shopify-based): exposes a public, unauthenticated JSON API returning real structured product data — no bot protection encountered on any request.
- **Bing Lee**: blocks essentially every path except the bare homepage with a 403, including search, category browsing, and product pages — confirmed even with realistic browser headers, session cookies, and a referer header. Consistent with active bot-management (WAF-style) protection.
- **Harvey Norman**: returns a bot-detection interstitial ("Pardon Our Interruption") on search pages instead of results, consistent with Akamai/PerimeterX-style protection.

Getting past Bing Lee's or Harvey Norman's protection reliably would require headless-browser stealth techniques and likely proxy rotation — significant added complexity, materially higher latency/cost, no guarantee of success, and a much more clearly ToS-violating posture than fetching a public JSON endpoint. That trade-off was rejected.

**Decision: this feature ships against JB Hi-Fi only.** Multi-retailer comparison is out of scope for this design; it can be revisited later if a real API or paid product-data aggregator becomes available for the other retailers.

## Data source: JB Hi-Fi public products.json API

No scraping (HTML parsing) is required. JB Hi-Fi's storefront (Shopify) exposes collections as JSON, and this is an **officially documented, sanctioned read path** — JB Hi-Fi publishes `/agents.md` (a Shopify "agent instructions" convention) explicitly listing `GET /collections/{handle}/products.json` under "Read-Only Browsing (No Authentication Required)" for AI agents. This removes the ToS ambiguity earlier drafts of this design flagged as a risk for unofficial scraping.

```
GET https://www.jbhifi.com.au/collections/{handle}/products.json?limit=250
```

**Important limitation found during reconnaissance:** JB Hi-Fi has no single comprehensive "all laptops" collection. Their real site navigation (Computers → Laptops → Windows laptops) is powered by a client-side Algolia search widget, not a queryable Shopify collection — and attempts to find its API credentials in the site's JS bundles came up empty (the search config appears to be fetched dynamically, not embedded statically, so finding it would require observing live network traffic with a headless browser). JB Hi-Fi's public JSON API only exposes fixed collections, most of which are seasonal/promotional (e.g. `hot-deals-on-dell-laptops`, `deals-on-gaming-laptops`) and are frequently empty once a promotion ends.

**Decision (path forward):** rather than invest further time chasing full catalog coverage — via headless-browser network inspection to recover Algolia credentials, or reconsidering the retailer entirely — this design ships against a small, honestly-scoped, genuinely live catalog now. Live-tested against the following fixed list of collection handles:

| Handle | Live product count (at time of writing) |
|---|---|
| `computers-tablets` | 4 |
| `hot-deals-on-laptops` | 2 |
| `hot-deals-on-lenovo-laptops` | 2 |
| `hot-deals-on-dell-laptops` | 0 |
| `hot-deals-on-hp-envy-laptops` | 0 |
| `hot-deals-on-lenovo-and-msi-laptops` | 0 |
| `hot-deals-on-microsoft-surface-laptops` | 0 |
| `hot-deals-on-microsoft-surface-laptop-4` | 0 |
| `hot-deals-on-msi-gaming-laptops` | 0 |
| `deals-on-gaming-laptops` | 0 |
| `amd-ryzen-laptops` | 0 |
| `hot-deals-on-2-in-1-laptops` | 0 |
| `hot-deals-on-notebook-computers` | 0 |
| `extended-range-gaming-pcs-and-laptops` | 0 |
| `home-office-essentials-computers-and-laptops` | 0 |

**Result: 8 unique, real, live products today**, all distinct handles (no overlap across collections):

| Title | Vendor | Price (AUD) | Source collection |
|---|---|---|---|
| Microsoft Surface Laptop 13.8-inch Snapdragon X2 Elite 512GB/16GB Black (8th Edition) | MICROSOFT | 2399.00 | computers-tablets |
| Microsoft Surface Pro 13-inch Snapdragon X2 Plus 512GB/16GB Black (12th Edition) | MICROSOFT | 2349.00 | computers-tablets |
| HP 14a-nf0007TU 14" HD Chromebook Laptop (Intel N100)[64GB] | HP | 299.00 | computers-tablets |
| Lenovo Duet 11" WUXGA Chromebook Laptop (MTK838)[128GB] | LENOVO | 399.00 | computers-tablets |
| Lenovo IdeaPad Slim 3 14" HD Chromebook Laptop (128GB) | LENOVO | 399.00 | hot-deals-on-laptops |
| HP 15a-nb0009TU 15.6" Full HD Chromebook Laptop with Gemini (128GB)[Intel i3] | HP | 599.00 | hot-deals-on-laptops |
| Lenovo Yoga 7 EVO 14" WUXGA 2-in-1 OLED Laptop (Intel Core Ultra 5)[512GB] | LENOVO - YOGA | 1299.00 | hot-deals-on-lenovo-laptops |
| Lenovo Yoga 7 EVO 14" 2.8K 2-in-1 AI PC Laptop (Intel Core Ultra 7-155H)[1TB] | LENOVO - YOGA | 1799.00 | hot-deals-on-lenovo-laptops |

This is a deliberate, accepted trade-off: a small, honestly-scoped live catalog over a larger one built on fragile reverse-engineering or ToS-risky bypass techniques. The full handle list (including the currently-empty ones) is still fetched each refresh, since a promotion going live later would start returning products with zero code changes — dropping the empty handles now would mean re-discovering them later.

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
- `computers-tablets` also includes tablets and desktops alongside laptops in principle, but in practice all 4 current items are laptop-class. Filtering by title keywords (`laptop`, `notebook`, `chromebook`, `2-in-1`) is still applied to every collection as a safety net, in case a non-laptop item appears later.
- `product_type` is a flat `"COMPUTERS"` for everything seen — not useful for sub-filtering.
- `tags` includes `Brand:{Name}` and stock status (`InStock`) — usable directly, no parsing of separate detail pages needed for these.
- `body_html` contains free-text marketing prose (not a spec table). Structured spec extraction (CPU, RAM, storage, display size) is done via regex against the **product title**, which reliably follows a `{Brand} {Model} {size}-inch {CPU} {storage}GB/{ram}GB {color}`-ish pattern in JB Hi-Fi's titles (with variation — e.g. `[64GB]` bracket suffixes, `(128GB)` parenthetical forms), falling back to leaving a spec field absent if no pattern matches. No second HTTP request per product is needed — everything comes from the one collection JSON response. This replaces the earlier draft's separate "fetch each product's detail page" step, which is unnecessary for this data source.
- Every collection response seen so far fits in a single page (`limit=250` is the max Shopify allows; the largest of these collections has 4 items) — no pagination loop is needed for this fixed handle list, though the fetch code should still pass `limit=250` explicitly rather than relying on a smaller default.

**Known risk (accepted):** this endpoint is officially documented for agent use, but the specific list of 15 collection handles is not — JB Hi-Fi could rename, retire, or add promotional collections at any time, and title formatting could change. No SLA exists for either. This is accepted as an ongoing maintenance cost of a small, real catalog.

## Architecture

New server-side modules, following the existing Vercel serverless-function convention already used by `api/recommend.js`:

```
api/
  lib/
    jbhifi.js      — fetchCollection(handle): talks to JB Hi-Fi's products.json API
    normalize.js    — isLaptopProduct, parseSpecsFromTitle, classifyCategory, inferUses,
                       normalizeProduct: pure functions mapping raw JB Hi-Fi products into
                       the common Product shape
    cache.js         — get/set against Vercel KV (Upstash Redis)
    catalog.js        — getCatalog(): orchestrates fetch-all-handles + normalize + cache,
                         shared by both endpoints below
  search-products.js  — new endpoint: filters in (query text, brand, cats, ram, uses,
                         maxPrice), filtered product list out
  recommend.js         — updated to call catalog.js instead of filtering the local
                          hardcoded `products` array; product IDs become JB Hi-Fi handles
                          (strings), not integers
```

The frontend catalog/compare views and the existing `AiAdvisor` chat both end up sourcing product data through this same server-side path. No JB Hi-Fi credentials or fetch logic are exposed to the browser.

**Caching refinement:** because the entire live catalog is only ~8 products across a fixed, small list of collection handles, the design caches the *whole normalized catalog* under one cache key, not one cache entry per user search. `search-products.js` reads the cached catalog and applies filters (text/brand/category/RAM/uses/price) in-memory per request — this is simpler than per-query cache keys and just as fast, since filtering ~8-50 in-memory objects is effectively free compared to the network fetch it avoids.

## Data flow per search

1. Frontend sends filters (search text, brands, categories, ram tiers, uses, maxPrice) to `/api/search-products`.
2. Endpoint calls `catalog.js#getCatalog()`:
   - Checks Vercel KV for the cached catalog (`key: "jbhifi:catalog"`).
   - **Cache hit:** use cached normalized product list.
   - **Cache miss:** fetch all 15 collection handles in parallel via `jbhifi.js#fetchCollection(handle)`, flatten results, de-duplicate by `handle` (a product could theoretically appear in more than one collection), run each through `normalize.js` (which also drops non-laptop-class items), cache the resulting list in Vercel KV with a 6–12h TTL, then use it.
3. `normalize.js#normalizeProduct` maps each raw JB Hi-Fi product into the common `Product` shape. This intentionally matches the field names the existing components (`ProductDetail.jsx`, `ComparePanel.jsx`) already read as top-level scalars — `proc`/`ram`/`stor`/`disp` are NOT nested under a `specs` object:
   ```
   {
     id,            // JB Hi-Fi product handle (string)
     name,          // title
     price,         // variants[0].price, parsed to a number
     imageUrl,      // images[0].src
     url,           // https://www.jbhifi.com.au/products/{handle}
     retailer,      // "JB Hi-Fi"
     brand,         // vendor, as provided by JB Hi-Fi
     cat,           // "Laptop" | "2-in-1", classified from title
     uses,          // string[] subset of ["personal","school","business"], heuristically
                     // inferred from price (see Frontend changes)
     inStock,       // boolean, from "InStock" tag presence
     proc, ram, stor, disp,  // each present only if the title-parse regex matched that
                              // part; absent (undefined) otherwise
     specs,         // string[] of short chip labels for ProductCard, built from
                     // whichever of disp/proc/ram/stor were found (existing UI contract)
   }
   ```
4. `search-products.js` filters the cached catalog in-memory against the request's filters and returns the result as JSON.
5. If the JB Hi-Fi fetch fails entirely (all handles error/time out) on a cache miss, the endpoint returns `{ products: [], error: true }` rather than throwing — the frontend shows an error state rather than crashing. A partial failure (some handles fail, others succeed) still returns whatever succeeded.

## Frontend changes

- Catalog/compare views switch from `import { products } from './data/products.js'` to fetching `/api/search-products`, with loading and empty/error states added.
- `filterOptions.js` keeps `USES` and `CATEGORIES` as static arrays (fixed concepts, not retailer-derived). `BRANDS` and `RAMS` are no longer static — they're derived at runtime from whatever's actually in the fetched catalog, since a hardcoded brand/RAM list would drift out of sync with live data (e.g. the current hardcoded list has "Surface" as a brand; live JB Hi-Fi data reports the vendor as "Microsoft").
- **Use-case filter (kept, heuristic):** since JB Hi-Fi data has no personal/school/business classification, `uses` is inferred from price: price ≤ $900 → `["personal", "school"]`; $900 < price ≤ $1800 → `["personal", "school", "business"]`; price > $1800 → `["business"]`. This is explicitly approximate, not curated — accepted as a deliberate trade-off.
- **Advisor note (dropped):** the per-product "why" editorial text has no equivalent in retailer data and is not synthesized. `ProductDetail`'s "Advisor note" section is removed. The AI advisor chat already generates tailored, conversational reasoning per interaction, which covers this need without requiring static per-product text.
- **Weight and battery life (dropped):** removed from `ProductDetail`'s spec table and `ComparePanel`'s comparison rows — no reliable source for these fields without per-product detail-page fetches, which this design deliberately avoids (see Data source section).
- `src/data/products.js` (Surface-specific static device data) is retired once the dynamic catalog is live. `src/data/bundles.js` (Microsoft 365 software subscription bundles) is unrelated to the retailer device catalog and is unaffected by this change.
- `AiAdvisor.jsx` currently resolves `recommendedIds` (from `/api/recommend`) against a locally-imported `products` array — this must change to resolve against the live catalog fetched from `/api/search-products` instead. Additionally, product IDs are now JB Hi-Fi handles (strings, e.g. `"microsoft-surface-laptop-..."`), not integers — `api/recommend.js`'s `[product:ID]` marker regex (currently `\[product:(\d+)\]`) and `parseInt` call must be updated to handle string IDs.
- Every product card/detail view displays the retailer name ("JB Hi-Fi") and links out to the real product URL, since there's now only one data source and users should be able to verify/purchase.

## Caching infra

Vercel KV (Upstash Redis), provisioned as a free-tier KV store from the Vercel dashboard and wired in via env vars (`KV_REST_API_URL` / `KV_REST_API_TOKEN`), the same pattern already used for `ANTHROPIC_API_KEY`. This gives real cross-request caching, which a plain in-memory cache cannot reliably provide across Vercel's stateless serverless invocations.

## Known risks / trade-offs

- **Small catalog:** ~8 live products today, not a comprehensive representation of JB Hi-Fi's actual laptop range. This is the central, explicit trade-off of this design (see Data source section) — accepted in favor of shipping something genuinely live, low-risk, and officially sanctioned rather than continuing to chase full coverage.
- **Fragile, unofficial collection list:** the 15 hardcoded collection handles could be renamed or retired by JB Hi-Fi at any time without notice; new relevant promotional collections won't be picked up automatically. No SLA exists for this list.
- **Single point of failure:** with only one data source, a JB Hi-Fi-side outage means the entire catalog goes empty on a cache miss. Mitigated by cache TTL and a clear frontend error state; stale-while-revalidate is explicitly out of scope (see below).
- **Spec completeness:** title-regex parsing will miss or misparse specs for products whose titles don't follow the common pattern. Accepted — partial spec data beats none, and the UI degrades gracefully per-field.
- **Heuristic use-case tagging:** price-based `uses` inference is approximate, not curated judgment. Accepted per the Frontend changes section.
- **Single-retailer positioning:** narrower than the original three-retailer request, traded off against reliability given Bing Lee/Harvey Norman's bot protection (see Retailer scope section).

## Out of scope for this design

- Bing Lee and Harvey Norman integration (blocked by bot protection — see Retailer scope section). Revisit only if an official API or paid aggregator becomes available.
- Headless-browser scraping, Algolia-credential extraction, or any anti-bot bypass technique.
- Expanding catalog coverage beyond the 15 fixed collection handles (e.g. via crawling `/collections/all` or discovering new promotional collections automatically).
- Stale-while-revalidate or background cache warming (plain TTL cache is sufficient for v1).
- Weight and battery-life spec fields, and the per-product "Advisor note" editorial text (no reliable source; see Frontend changes).
- Stock/inventory-level accuracy guarantees beyond the `InStock`/absence-of-tag signal in the listing JSON.
