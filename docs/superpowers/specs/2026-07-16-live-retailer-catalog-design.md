# Live Retailer Catalog — Design

## Problem

Surface Advisor currently ships with a fully hardcoded product catalog (`src/data/products.js`, `src/data/bundles.js`) scoped to Microsoft Surface devices only. Product existence, specs, images, and price are all static and require code changes to update. The goal is to replace this with live, real-time laptop/computing-device data pulled from three Australian electronics retailers — JB Hi-Fi, Bing Lee, and Harvey Norman — so the catalog reflects real, current retailer inventory and pricing without hardcoding.

This also broadens the app's scope from "Microsoft Surface advisor" to a general laptop/computing-device advisor across these three retailers.

(Jaycar was originally considered as a third retailer but was dropped in favor of Harvey Norman, since Jaycar's catalog — components, tools, hobbyist electronics — doesn't meaningfully overlap with laptops/tablets.)

## Data source

No public product APIs exist for JB Hi-Fi, Bing Lee, or Harvey Norman. Data will be obtained via server-side web scraping of each retailer's public search/listing and product-detail pages.

**Known risk (accepted, not resolved by this design):** scraping these sites may conflict with their terms of service, and page structures may change without notice, breaking a given retailer's scraper. This is a deliberate trade-off given no other data source is available; each retailer's scraper is isolated so a break in one doesn't take down the others. If this app is ever used beyond a personal/internal tool, this should be revisited.

## Architecture

New server-side modules, following the existing Vercel serverless-function convention already used by `api/recommend.js`:

```
api/
  lib/
    retailers/
      jbhifi.js         — search(query) + getDetails(url) for JB Hi-Fi
      binglee.js         — same shape for Bing Lee
      harveynorman.js    — same shape for Harvey Norman
      normalize.js       — maps each retailer's raw fields into one common Product shape
    cache.js             — get/set against Vercel KV (Upstash Redis)
  search-products.js     — new endpoint: query/filters in, merged+cached product list out
  recommend.js           — updated to call the same search-products logic instead of
                            filtering the local hardcoded `products` array
```

The frontend catalog/compare views and the existing `AiAdvisor` chat both end up sourcing product data through this same server-side path. No retailer API keys or scraping logic are exposed to the browser.

## Data flow per search

1. Frontend sends a query (search term + filters) to `/api/search-products`.
2. Endpoint builds a cache key from the normalized query and checks Vercel KV.
   - **Cache hit:** return cached results immediately.
   - **Cache miss:** run all three retailers' `search(query)` in parallel, each returning a capped list (e.g. top 8 listing results) of `{name, price, image, url}`.
3. For each listing result, fetch its individual product detail page in parallel (bounded concurrency) to extract specs — processor, RAM, storage, display, weight, battery — where the retailer's page exposes them.
4. `normalize.js` maps every retailer's result into one common `Product` shape:
   ```
   {
     id,            // synthesized from retailer + url hash
     name,
     price,
     image,
     url,
     retailer,      // "JB Hi-Fi" | "Bing Lee" | "Harvey Norman"
     brand,
     category,
     specs: {       // fields present only if actually found on the detail page
       proc, ram, stor, disp, wt, bat
     }
   }
   ```
5. The merged, normalized list is cached in Vercel KV with a TTL (6–12h), then returned to the caller.
6. If one retailer's scrape fails or times out, it is dropped silently from that response rather than failing the whole request — partial results beat none. No error is surfaced to the user unless *all* retailers fail.

## Frontend changes

- Catalog/compare views switch from `import products from './data/products.js'` to fetching `/api/search-products`, with loading and empty/error states added.
- `filterOptions.js` stays, but filters degrade gracefully: brand/price/category filters always work (sourced directly from listings); spec-based filters (RAM/CPU/etc.) only apply to products where that field was actually found during detail-page scraping.
- `src/data/products.js` and `src/data/bundles.js` (Surface-specific static data) are retired once the dynamic catalog is live.
- `AiAdvisor.jsx`'s UI and its POST to `/api/recommend` are unchanged; only what `api/recommend.js` does server-side changes (it now searches live retailer data instead of filtering a local array).

## Caching infra

Vercel KV (Upstash Redis), provisioned as a free-tier KV store from the Vercel dashboard and wired in via env vars (`KV_REST_API_URL` / `KV_REST_API_TOKEN`), the same pattern already used for `ANTHROPIC_API_KEY`. This gives real cross-request caching, which a plain in-memory cache cannot reliably provide across Vercel's stateless serverless invocations.

## Known risks / trade-offs

- **Fragility:** retailer HTML/selectors can change without notice, silently breaking that scraper. Mitigated by isolating each retailer into its own module.
- **ToS/legal exposure:** scraping may conflict with retailer terms of service (accepted trade-off, see Data source section).
- **Latency:** a first-time (cache-miss) query is slow — search + N detail-page fetches × 3 retailers. Caching absorbs repeat-query cost; first-hit UX needs a clear loading state.
- **Blocking:** retailers may rate-limit or block scraper requests. Mitigated by capping requests per search (e.g. top 8 listings per retailer) and caching aggressively, but not eliminated.

## Out of scope for this design

- Stale-while-revalidate or background cache warming (plain TTL cache is sufficient for v1).
- Stock/inventory-level accuracy guarantees beyond what's visible on the retailer's page at scrape time.
- Any retailer beyond JB Hi-Fi, Bing Lee, and Harvey Norman.
