# Product Detail Modal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clicking a laptop opens a centered modal popup with the product picture and the full spec sheet, replacing the bottom-of-page detail section.

**Architecture:** ProductDetail.jsx itself becomes the modal (backdrop + centered panel + image + existing content + Escape/backdrop/× close paths); App.jsx moves its render out of the products-tab conditional to the component root so advisor clicks overlay any tab.

**Tech Stack:** React 19, Tailwind, Vitest.

Spec: `docs/superpowers/specs/2026-07-19-product-detail-modal-design.md`

## Global Constraints

- Close paths, exactly: × button, backdrop click (panel clicks must not close), Escape key.
- Modal content order: image (skipped when `imageUrl` is null), name, retailer, Specifications table (existing rows logic untouched, including title-parsed fallback), Starting price row, "View on JB Hi-Fi" link when `url` exists, bundle pricing row when `selectedBundle` set.
- `role="dialog"`, `aria-modal="true"` on the panel; × keeps `aria-label="Close"`.
- Untouched: scraper/API, ProductCard, filters, sorting, compare, bundles, AiAdvisor.

---

### Task 1: Convert ProductDetail to a modal and hoist its render in App.jsx

**Files:**
- Modify: `src/components/ProductDetail.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes: existing `ProductDetail({ product, selectedBundle, onClose })` props — signature unchanged.

- [ ] **Step 1: Rework ProductDetail.jsx into a modal**

Replace the entire contents of `src/components/ProductDetail.jsx` with:

```js
import { money } from "../utils/format";
import React, { useEffect } from "react";

const SPEC_ROWS = [
  ["CPU", "cpu"],
  ["GPU", "gpu"],
  ["RAM", "ram"],
  ["Storage", "storage"],
  ["Display", "display"],
  ["OS", "os"],
  ["Weight", "weight"],
  ["Battery", "battery"],
];

// Fallback for products without facet data (or stale cached products
// predating the specifications field): the title-parsed fields.
const FALLBACK_ROWS = [
  ["Category", "cat"],
  ["Processor", "proc"],
  ["RAM", "ram"],
  ["Storage", "stor"],
  ["Display", "disp"],
];

export default function ProductDetail({ product, selectedBundle, onClose }) {
  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const specifications = product.specifications ?? {};
  const rows =
    Object.keys(specifications).length > 0
      ? SPEC_ROWS.filter(([, key]) => specifications[key]).map(([label, key]) => [label, specifications[key]])
      : FALLBACK_ROWS.map(([label, key]) => [label, product[key]]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-4"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" onClick={onClose} aria-label="Close" className="float-right text-base text-slate-500 hover:text-slate-900">
          ×
        </button>

        {product.imageUrl && (
          <img src={product.imageUrl} alt={product.name} className="mb-3 h-48 w-full object-contain" />
        )}

        <h3 className="mb-1 text-sm font-medium text-slate-900">{product.name}</h3>
        <p className="mb-3 text-xs text-slate-500">{product.retailer}</p>

        <p className="mb-1 text-[10px] font-medium uppercase tracking-widest text-slate-400">Specifications</p>
        <table className="w-full table-fixed border-collapse text-xs">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label} className="border-b border-slate-200">
                <td className="w-[42%] py-1.5 text-slate-500">{label}</td>
                <td className="py-1.5 font-medium text-slate-900">{value}</td>
              </tr>
            ))}
            <tr className="border-b border-slate-200">
              <td className="w-[42%] py-1.5 text-slate-500">Starting price</td>
              <td className="py-1.5 font-medium text-slate-900">{money(product.price)}</td>
            </tr>
          </tbody>
        </table>

        {product.url && (
          <a
            href={product.url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 block rounded-lg bg-blue-50 px-3 py-2 text-[11px] text-blue-700 hover:bg-blue-100"
          >
            View on {product.retailer ?? "JB Hi-Fi"} ↗
          </a>
        )}

        {selectedBundle && (
          <div className="mt-2.5 flex items-center justify-between rounded-lg bg-slate-100 px-3.5 py-2.5">
            <span className="text-xs text-slate-500">Device + {selectedBundle.name}</span>
            <strong className="text-base font-medium text-slate-900">
              {money(product.price)} + {money(selectedBundle.price)}/{selectedBundle.period}
            </strong>
          </div>
        )}
      </section>
    </div>
  );
}
```

- [ ] **Step 2: Hoist the ProductDetail render in App.jsx**

In `src/App.jsx`, replace:

```js
            <ProductGrid
              products={sortedProducts}
              selectedId={selectedProductId}
              compareA={compareA}
              compareB={compareB}
              onSelect={(id) => setSelectedProductId((current) => (current === id ? null : id))}
              onCompare={handleCompare}
              onReset={resetFilters}
              onAdvise={(product) => sendPrompt(`Tell me more about the ${product.name} — key selling points, who it's best for, and how I should pitch it to a customer.`)}
            />

            <ProductDetail
              product={selectedProduct}
              selectedBundle={selectedBundle}
              onClose={() => setSelectedProductId(null)}
            />
          </>
        )}
```

with:

```js
            <ProductGrid
              products={sortedProducts}
              selectedId={selectedProductId}
              compareA={compareA}
              compareB={compareB}
              onSelect={(id) => setSelectedProductId((current) => (current === id ? null : id))}
              onCompare={handleCompare}
              onReset={resetFilters}
              onAdvise={(product) => sendPrompt(`Tell me more about the ${product.name} — key selling points, who it's best for, and how I should pitch it to a customer.`)}
            />
          </>
        )}
```

Then replace:

```js
      <AiAdvisor
        ref={advisorRef}
        products={products}
        onSelectProduct={(id) => {
          setSelectedProductId(id);
          setActiveTab("products");
        }}
      />
```

with:

```js
      <ProductDetail
        product={selectedProduct}
        selectedBundle={selectedBundle}
        onClose={() => setSelectedProductId(null)}
      />

      <AiAdvisor
        ref={advisorRef}
        products={products}
        onSelectProduct={(id) => {
          setSelectedProductId(id);
          setActiveTab("products");
        }}
      />
```

- [ ] **Step 3: Run the full test suite**

Run: `npm test`
Expected: all passing (50 tests), no regressions.

- [ ] **Step 4: Manually verify in the browser**

Use the running `vercel dev` at http://localhost:3000 (start with `npx vercel dev --listen 3000 --yes` if needed). Verify:
- Clicking a grid card opens a centered popup with the product image and spec sheet; the page behind is dimmed.
- × button, clicking the dim backdrop, and pressing Escape each close it; clicking inside the panel does not close it.
- With a bundle selected on the M365 Bundles tab, opening a product shows the device+bundle pricing row.
- No detail section renders below the grid anymore.

- [ ] **Step 5: Commit**

```bash
git add src/components/ProductDetail.jsx src/App.jsx
git commit -m "Show product details in a modal popup with the product image"
```
