# Product Detail Modal — Design

Date: 2026-07-19
Status: Approved

## Purpose

The product detail currently renders as a section at the bottom of the
products tab, below the grid — easy to miss. Clicking a laptop should instead
open a popup with the product picture and the full spec sheet.

## Requirements

- Clicking a product card opens a modal dialog; the bottom-of-page detail
  section is removed entirely.
- Modal content, top to bottom: product image (`imageUrl`), product name,
  retailer name, the Specifications table (same logic as today, including the
  title-parsed fallback for products without facet data), Starting price row,
  "View on JB Hi-Fi" link (when `url` exists), and the device+bundle pricing
  row when a bundle is selected.
- Close paths: × button, clicking the backdrop, pressing Escape.
- Clicking an AI-advisor recommendation opens the same modal (it already sets
  `selectedProductId` and switches to the Products tab — no advisor changes).
- Accessibility: `role="dialog"`, `aria-modal="true"`, × keeps its
  `aria-label="Close"`.

## Components

### `src/components/ProductDetail.jsx` (modified)

Becomes the modal itself — no generic Modal wrapper (it is the app's only
modal). Structure:

- Outer: `fixed inset-0 z-50` backdrop (`bg-slate-900/50`), centers the panel,
  `onClick` closes. Panel `onClick` stops propagation.
- Panel: white rounded card, `max-w-md w-full`, `max-h-[85vh] overflow-y-auto`.
- Image: `imageUrl` rendered `h-48 w-full object-contain` (skip the `<img>`
  when `imageUrl` is null).
- A `useEffect` keydown listener calls `onClose` on Escape; registered only
  while a product is shown.
- All existing content (spec rows logic, price row, retailer link, bundle row)
  carries over unchanged.

### `src/App.jsx` (modified)

- The `<ProductDetail product={selectedProduct} selectedBundle={selectedBundle}
  onClose={() => setSelectedProductId(null)} />` render moves from inside the
  products-tab conditional to the component root (next to `<AiAdvisor>`), so
  the modal overlays any tab.

## Untouched

Scraper/API, ProductCard, grid selection highlight, sidebar filters, sorting,
compare tab, bundles, AI advisor.

## Testing

No component-test infrastructure exists; the full unit suite must stay green.
Manual browser verification: open via grid card and via advisor mini-card;
close via ×, backdrop, and Escape; bundle row appears when a bundle is
selected; a no-facet product still shows fallback rows.
