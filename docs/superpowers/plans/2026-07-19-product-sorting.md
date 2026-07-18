# Product Sorting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a sort dropdown to the products grid (Featured, price both ways, name, brand), client-side only.

**Architecture:** A pure `sortProducts(products, sortKey)` utility sorts the already-filtered list; App.jsx holds a `sortKey` state and feeds `sortedProducts` to ProductGrid. No API changes.

**Tech Stack:** React 19, Vite, Vitest.

Spec: `docs/superpowers/specs/2026-07-19-product-sorting-design.md`

## Global Constraints

- Sort keys, exactly: `featured` (default, input order unchanged), `price-asc`, `price-desc`, `name`, `brand` (ties broken by name). Unknown key → featured behavior.
- `sortProducts` never mutates its input array.
- Sorting composes after filtering; AI advisor, compare tab, bundles, and detail lookup are untouched.

---

### Task 1: `sortProducts` utility

**Files:**
- Create: `src/utils/sortProducts.js`
- Test: `src/utils/sortProducts.test.js`

**Interfaces:**
- Produces: `sortProducts(products: Product[], sortKey: string): Product[]` — used by Task 2 (App.jsx). Products have `price: number`, `name: string`, `brand: string`.

- [ ] **Step 1: Write the failing tests**

Create `src/utils/sortProducts.test.js`:

```js
import { describe, it, expect } from "vitest";
import { sortProducts } from "./sortProducts.js";

const PRODUCTS = [
  { id: "b", name: "Zephyrus G14", brand: "ASUS", price: 2499 },
  { id: "a", name: "MacBook Air", brand: "APPLE", price: 1699 },
  { id: "c", name: "IdeaPad Slim 3", brand: "LENOVO", price: 649 },
  { id: "d", name: "MacBook Pro", brand: "APPLE", price: 3499 },
];

describe("sortProducts", () => {
  it("returns the input order unchanged for 'featured'", () => {
    expect(sortProducts(PRODUCTS, "featured").map((p) => p.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("sorts by price ascending and descending", () => {
    expect(sortProducts(PRODUCTS, "price-asc").map((p) => p.id)).toEqual(["c", "a", "b", "d"]);
    expect(sortProducts(PRODUCTS, "price-desc").map((p) => p.id)).toEqual(["d", "b", "a", "c"]);
  });

  it("sorts by name A-Z", () => {
    expect(sortProducts(PRODUCTS, "name").map((p) => p.id)).toEqual(["c", "a", "d", "b"]);
  });

  it("sorts by brand A-Z with name as tiebreaker", () => {
    expect(sortProducts(PRODUCTS, "brand").map((p) => p.id)).toEqual(["a", "d", "b", "c"]);
  });

  it("falls back to featured order for an unknown key", () => {
    expect(sortProducts(PRODUCTS, "bogus").map((p) => p.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("does not mutate the input array", () => {
    const input = [...PRODUCTS];
    sortProducts(input, "price-asc");
    expect(input.map((p) => p.id)).toEqual(["b", "a", "c", "d"]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/utils/sortProducts.test.js`
Expected: FAIL with "Cannot find module './sortProducts.js'" (or equivalent resolve error)

- [ ] **Step 3: Write the implementation**

Create `src/utils/sortProducts.js`:

```js
const COMPARATORS = {
  "price-asc": (a, b) => a.price - b.price,
  "price-desc": (a, b) => b.price - a.price,
  name: (a, b) => a.name.localeCompare(b.name),
  brand: (a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name),
};

export function sortProducts(products, sortKey) {
  const comparator = COMPARATORS[sortKey];
  if (!comparator) return [...products];
  return [...products].sort(comparator);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/utils/sortProducts.test.js`
Expected: PASS, 6 tests. Then run the full suite: `npm test` — expected all passing, no regressions.

- [ ] **Step 5: Commit**

```bash
git add src/utils/sortProducts.js src/utils/sortProducts.test.js
git commit -m "Add sortProducts utility for the products grid"
```

---

### Task 2: Sort dropdown in App.jsx

**Files:**
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes: `sortProducts` from Task 1.

- [ ] **Step 1: Import and add state + memo**

In `src/App.jsx`, replace:

```js
import { deriveFilterOptions } from "./utils/deriveFilterOptions";
```

with:

```js
import { deriveFilterOptions } from "./utils/deriveFilterOptions";
import { sortProducts } from "./utils/sortProducts";
```

Replace:

```js
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState(false);
```

with:

```js
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState(false);
  const [sortKey, setSortKey] = useState("featured");
```

Replace:

```js
  const filteredProducts = useMemo(() => filterProducts(products, filters), [products, filters]);
```

with:

```js
  const filteredProducts = useMemo(() => filterProducts(products, filters), [products, filters]);
  const sortedProducts = useMemo(() => sortProducts(filteredProducts, sortKey), [filteredProducts, sortKey]);
```

- [ ] **Step 2: Add the dropdown and feed the grid the sorted list**

Replace:

```js
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium text-slate-900">Recommended products</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-500">
                {filteredProducts.length} match{filteredProducts.length !== 1 ? "es" : ""}
              </span>
            </div>

            <ProductGrid
              products={filteredProducts}
```

with:

```js
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium text-slate-900">Recommended products</h2>
              <div className="flex items-center gap-2">
                <select
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-600"
                  value={sortKey}
                  onChange={(event) => setSortKey(event.target.value)}
                >
                  <option value="featured">Featured</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="name">Name</option>
                  <option value="brand">Brand</option>
                </select>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-500">
                  {filteredProducts.length} match{filteredProducts.length !== 1 ? "es" : ""}
                </span>
              </div>
            </div>

            <ProductGrid
              products={sortedProducts}
```

(Only the `products` prop line of ProductGrid changes; its other props stay as they are.)

- [ ] **Step 3: Run the full test suite**

Run: `npm test`
Expected: all tests passing, no regressions.

- [ ] **Step 4: Manually verify in the browser**

Run `npx vercel dev --listen 3000 --yes` (or use the already-running instance), open http://localhost:3000. Expected: dropdown appears next to the matches badge; "Price: Low to High" reorders the grid cheapest-first; "Brand" groups by brand alphabetically; "Featured" restores the original order. Sidebar filters keep working while sorted.

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx
git commit -m "Add sort dropdown to the products grid"
```
