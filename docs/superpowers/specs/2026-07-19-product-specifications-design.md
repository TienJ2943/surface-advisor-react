# Product Specifications — Design

Date: 2026-07-19
Status: Approved

## Purpose

Product detail views only show specs parsed out of product titles. JB Hi-Fi's
Algolia records carry a structured `facets` object with the real spec sheet
(~68% of the 375 live laptops have the full sheet; RAM alone covers 89%).
Retrieve it and show a Specifications section per product. Products without
data simply show nothing for the missing rows.

## Requirements

- The scraper retrieves the `facets` attribute in its existing single Algolia
  query. No additional HTTP requests.
- Each normalized Product gains a `specifications` object with up to 8 keys,
  each a display-ready string. Missing or empty facets → key omitted. No
  facets at all → `specifications: {}`.
- ProductDetail renders a "Specifications" section from that object, omitting
  absent rows. If `specifications` is empty, it falls back to the current
  title-parsed rows (Category/Processor/RAM/Storage/Display).
- Untouched: ProductCard spec chips, sidebar filters, compare tab, AI advisor
  — all keep using the existing title-parsed fields.

## Field mapping

Facet values are arrays; take the first element. Numbers are formatted as
shown. A field whose source facets are all missing/empty is omitted.

| Key       | Source facets                                              | Format example |
|-----------|------------------------------------------------------------|----------------|
| `cpu`     | "Processor Type" + "Processor Model Number" (joined by space; either alone if the other is missing) | `Intel Core Ultra 9 275HX` |
| `gpu`     | "Graphics card series", else "Graphics processor"; append "Graphics memory" when present | `GeForce RTX 5070 Ti 12GB` |
| `ram`     | "RAM (GB)"                                                 | `32GB` |
| `storage` | "Total Storage"                                            | `1TB` |
| `display` | "Display size (inches)" + `"` + "Screen Resolution" + "Refresh Rate (Hz)" + `Hz` (any subset, joined by space) | `16" WQXGA 240Hz` |
| `os`      | "Operating system"                                         | `Windows 11 Home` |
| `weight`  | "Product Weight (kg)" + ` kg`                              | `2.42 kg` |
| `battery` | "Battery WHr" + ` WHr`                                     | `80 WHr` |

## Components

### `api/lib/jbhifi.js` (modified)

`HIT_ATTRIBUTES` gains `"facets"`.

### `api/lib/normalize.js` (modified)

- New exported `extractSpecifications(facets): object` implementing the
  mapping table. Handles `undefined` facets, empty arrays, and empty-string
  first elements as "missing".
- `normalizeHit` adds `specifications: extractSpecifications(hit.facets)` to
  the Product shape.

### `src/components/ProductDetail.jsx` (modified)

The existing 5-row table renders under a "Specifications" heading from
`product.specifications` (rows: CPU, GPU, RAM, Storage, Display, OS, Weight,
Battery — absent keys omitted). When `specifications` has no keys, the
current title-parsed rows render instead.

## Caching note

The KV/in-process cache may serve the old Product shape (without
`specifications`) for up to the 8h TTL after deploy. ProductDetail must
tolerate `product.specifications` being `undefined` (treat as empty →
title-parsed fallback). Local dev has no KV and restarts clear the memo.

## Testing

TDD unit tests for `extractSpecifications` with real captured facet fixtures:
full sheet, partial sheet (RAM only), and empty/missing facets.

## Out of scope

- Connectivity/ports, dimensions, and other facet fields beyond the 8.
- Using facet data in filters, cards, compare, or the AI advisor.
