# Product Sorting — Design

Date: 2026-07-19
Status: Approved

## Purpose

Let users reorder the products grid. The catalog now holds ~375 laptops, so
catalog order alone is no longer enough to find anything.

## Requirements

- Sort options: Featured (default), Price: Low to High, Price: High to Low,
  Name (A–Z), Brand (A–Z).
- "Featured" preserves the order the API returns (JB Hi-Fi's own ranking).
- Sorting applies after filtering; it never interacts with the sidebar
  filters, the AI advisor, the compare tab, or the detail lookup.
- Client-side only. No API or backend changes.

## Components

### `src/utils/sortProducts.js` (new)

`sortProducts(products, sortKey): Product[]`

- `featured` → returns the input order unchanged.
- `price-asc` / `price-desc` → numeric sort on `price`.
- `name` → `localeCompare` on `name`.
- `brand` → `localeCompare` on `brand`, ties broken by `name`.
- Unknown key → falls back to `featured`.
- Non-mutating: always returns a new array.

Unit-tested (TDD), matching the existing `src/utils` test patterns.

### `src/App.jsx` (modified)

- New state: `const [sortKey, setSortKey] = useState("featured")`.
- New memo: `sortedProducts = useMemo(() => sortProducts(filteredProducts,
  sortKey), [filteredProducts, sortKey])`.
- `ProductGrid` receives `sortedProducts` instead of `filteredProducts`.
- The grid header row gains a `<select>` between the "Recommended products"
  heading and the "N matches" badge, styled to match the muted badge look,
  wired to `sortKey`.

## Out of scope

- Sorting bundles or the compare tab.
- Persisting the chosen sort across reloads.
- Server-side sorting.
