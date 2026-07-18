# Product Specifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Retrieve each laptop's structured spec sheet (CPU, GPU, RAM, storage, display, OS, weight, battery) from JB Hi-Fi's Algolia `facets` and show it in the product detail view, leaving missing rows blank.

**Architecture:** The existing single Algolia query additionally retrieves `facets`; a pure `extractSpecifications(facets)` maps ~13 facet fields into a display-ready 8-key `specifications` object on each Product; ProductDetail renders those rows, falling back to the old title-parsed rows when the object is empty or missing (stale cache tolerance).

**Tech Stack:** Node serverless (Vercel), React 19, Vitest.

Spec: `docs/superpowers/specs/2026-07-19-product-specifications-design.md`

## Global Constraints

- `specifications` keys, exactly: `cpu`, `gpu`, `ram`, `storage`, `display`, `os`, `weight`, `battery` — each a display-ready string; missing data → key omitted; no facets → `{}`.
- Facet values are arrays whose first element may be a number or a string (e.g. `[32]` or `["32"]`); both must work. Empty array or empty-string first element counts as missing.
- No additional HTTP requests — `facets` rides the existing query.
- ProductDetail must tolerate `product.specifications` being `undefined` (stale cache) by using the title-parsed fallback rows.
- Untouched: ProductCard chips, sidebar filters, compare tab, AI advisor.

---

### Task 1: Retrieve facets and extract specifications

**Files:**
- Modify: `api/lib/jbhifi.js` (HIT_ATTRIBUTES)
- Modify: `api/lib/normalize.js`
- Test: `api/lib/normalize.test.js`, `api/lib/jbhifi.test.js`

**Interfaces:**
- Produces: `extractSpecifications(facets: object|undefined): object` and a `specifications` property on every Product from `normalizeHit` — consumed by Task 2 (ProductDetail).

- [ ] **Step 1: Write the failing tests**

Append to `api/lib/normalize.test.js` (import `extractSpecifications` alongside the existing imports from `./normalize.js`):

```js
// Facet sheets captured live from the Algolia index on 2026-07-19.
const FACETS = {
  legion: {
    "Processor Type": ["Intel Core Ultra 9"],
    "Processor Model Number": ["275HX"],
    "Graphics card series": ["NVIDIA GeForce RTX 5070 Ti"],
    "Graphics processor": [],
    "Graphics memory": ["12GB"],
    "RAM (GB)": [32],
    "Total Storage": ["1TB"],
    "Display size (inches)": [16],
    "Screen Resolution": ["WQXGA"],
    "Refresh Rate (Hz)": [240],
    "Operating system": ["Windows 11 Home"],
    "Product Weight (kg)": [2.42],
    "Battery WHr": [80],
  },
  macbook: {
    "Processor Type": ["Apple M5"],
    "Processor Model Number": [],
    "Graphics card series": [],
    "Graphics processor": ["10 Core GPU"],
    "Graphics memory": [],
    "RAM (GB)": [24],
    "Total Storage": ["1TB"],
    "Display size (inches)": [14.2],
    "Screen Resolution": ["Liquid Retina XDR display"],
    "Refresh Rate (Hz)": [120],
    "Operating system": ["MacOS Sonoma"],
    "Product Weight (kg)": [],
    "Battery WHr": [72.4],
  },
  aftershock: {
    "Processor Type": ["AMD Ryzen 9"],
    "RAM (GB)": ["32"],
    "Operating system": ["Windows 11 Home"],
    "Product Weight (kg)": ["6"],
  },
};

describe("extractSpecifications", () => {
  it("maps a full facet sheet to all 8 keys", () => {
    expect(extractSpecifications(FACETS.legion)).toEqual({
      cpu: "Intel Core Ultra 9 275HX",
      gpu: "NVIDIA GeForce RTX 5070 Ti 12GB",
      ram: "32GB",
      storage: "1TB",
      display: '16" WQXGA 240Hz',
      os: "Windows 11 Home",
      weight: "2.42 kg",
      battery: "80 WHr",
    });
  });

  it("falls back to Graphics processor and omits keys with empty arrays", () => {
    expect(extractSpecifications(FACETS.macbook)).toEqual({
      cpu: "Apple M5",
      gpu: "10 Core GPU",
      ram: "24GB",
      storage: "1TB",
      display: '14.2" Liquid Retina XDR display 120Hz',
      os: "MacOS Sonoma",
      battery: "72.4 WHr",
    });
  });

  it("handles string-typed numbers and sparse sheets", () => {
    expect(extractSpecifications(FACETS.aftershock)).toEqual({
      cpu: "AMD Ryzen 9",
      ram: "32GB",
      os: "Windows 11 Home",
      weight: "6 kg",
    });
  });

  it("returns an empty object for missing facets", () => {
    expect(extractSpecifications(undefined)).toEqual({});
    expect(extractSpecifications({})).toEqual({});
  });
});

describe("normalizeHit specifications", () => {
  it("attaches extracted specifications to the product", () => {
    const product = normalizeHit({ ...HITS.dell, facets: FACETS.legion });
    expect(product.specifications.cpu).toBe("Intel Core Ultra 9 275HX");
  });

  it("attaches an empty object when the hit has no facets", () => {
    expect(normalizeHit(HITS.dell).specifications).toEqual({});
  });
});
```

In `api/lib/jbhifi.test.js`, inside the existing test `"queries the Algolia laptops category filtered to displayed products"`, add one assertion after the `expect(body.page).toBe(0);` line:

```js
    expect(body.attributesToRetrieve).toContain("facets");
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run api/lib/normalize.test.js api/lib/jbhifi.test.js`
Expected: FAIL — `extractSpecifications` is not exported (SyntaxError/undefined), the two `normalizeHit specifications` tests fail on `undefined`, and the jbhifi assertion fails because `attributesToRetrieve` lacks `"facets"`.

- [ ] **Step 3: Write the implementation**

In `api/lib/jbhifi.js`, replace:

```js
const HIT_ATTRIBUTES = ["title", "handle", "vendor", "price", "product_image", "availability"];
```

with:

```js
const HIT_ATTRIBUTES = ["title", "handle", "vendor", "price", "product_image", "availability", "facets"];
```

In `api/lib/normalize.js`, add above `normalizeHit`:

```js
// Facet values arrive as arrays whose first element may be a number or a
// string; empty arrays and empty strings mean "not provided".
function firstFacet(facets, key) {
  const value = facets?.[key]?.[0];
  if (value === undefined || value === null || value === "") return undefined;
  return String(value);
}

export function extractSpecifications(facets) {
  const specifications = {};

  const cpu = [firstFacet(facets, "Processor Type"), firstFacet(facets, "Processor Model Number")]
    .filter(Boolean)
    .join(" ");
  if (cpu) specifications.cpu = cpu;

  const gpuName = firstFacet(facets, "Graphics card series") ?? firstFacet(facets, "Graphics processor");
  if (gpuName) {
    const gpuMemory = firstFacet(facets, "Graphics memory");
    specifications.gpu = gpuMemory ? `${gpuName} ${gpuMemory}` : gpuName;
  }

  const ram = firstFacet(facets, "RAM (GB)");
  if (ram) specifications.ram = `${ram}GB`;

  const storage = firstFacet(facets, "Total Storage");
  if (storage) specifications.storage = storage;

  const displaySize = firstFacet(facets, "Display size (inches)");
  const refreshRate = firstFacet(facets, "Refresh Rate (Hz)");
  const display = [
    displaySize && `${displaySize}"`,
    firstFacet(facets, "Screen Resolution"),
    refreshRate && `${refreshRate}Hz`,
  ]
    .filter(Boolean)
    .join(" ");
  if (display) specifications.display = display;

  const os = firstFacet(facets, "Operating system");
  if (os) specifications.os = os;

  const weight = firstFacet(facets, "Product Weight (kg)");
  if (weight) specifications.weight = `${weight} kg`;

  const battery = firstFacet(facets, "Battery WHr");
  if (battery) specifications.battery = `${battery} WHr`;

  return specifications;
}
```

In `normalizeHit`'s returned object, replace:

```js
    inStock: IN_STOCK_STATUSES.has(hit.availability?.overallStatus),
```

with:

```js
    inStock: IN_STOCK_STATUSES.has(hit.availability?.overallStatus),
    specifications: extractSpecifications(hit.facets),
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run api/lib/normalize.test.js api/lib/jbhifi.test.js`
Expected: PASS. Then `npm test` — all passing, no regressions.

- [ ] **Step 5: Commit**

```bash
git add api/lib/jbhifi.js api/lib/normalize.js api/lib/normalize.test.js api/lib/jbhifi.test.js
git commit -m "Retrieve structured spec facets and extract per-product specifications"
```

---

### Task 2: Specifications section in ProductDetail

**Files:**
- Modify: `src/components/ProductDetail.jsx`

**Interfaces:**
- Consumes: `product.specifications` from Task 1 (may be `undefined` for stale cached products).

- [ ] **Step 1: Replace the rows table with a specifications-first version**

In `src/components/ProductDetail.jsx`, replace:

```js
const rows = [
  ["Category", "cat"],
  ["Processor", "proc"],
  ["RAM", "ram"],
  ["Storage", "stor"],
  ["Display", "disp"],
];
```

with:

```js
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
```

Then replace:

```js
export default function ProductDetail({ product, selectedBundle, onClose }) {
  if (!product) return null;
```

with:

```js
export default function ProductDetail({ product, selectedBundle, onClose }) {
  if (!product) return null;

  const specifications = product.specifications ?? {};
  const rows =
    Object.keys(specifications).length > 0
      ? SPEC_ROWS.filter(([, key]) => specifications[key]).map(([label, key]) => [label, specifications[key]])
      : FALLBACK_ROWS.map(([label, key]) => [label, product[key]]);
```

Then replace:

```js
      <table className="w-full table-fixed border-collapse text-xs">
        <tbody>
          {rows.map(([label, key]) => (
            <tr key={key} className="border-b border-slate-200">
              <td className="w-[42%] py-1.5 text-slate-500">{label}</td>
              <td className="py-1.5 font-medium text-slate-900">{product[key]}</td>
            </tr>
          ))}
```

with:

```js
      <p className="mb-1 text-[10px] font-medium uppercase tracking-widest text-slate-400">Specifications</p>
      <table className="w-full table-fixed border-collapse text-xs">
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-b border-slate-200">
              <td className="w-[42%] py-1.5 text-slate-500">{label}</td>
              <td className="py-1.5 font-medium text-slate-900">{value}</td>
            </tr>
          ))}
```

(The "Starting price" row and everything below it stay unchanged.)

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: all passing, no regressions.

- [ ] **Step 3: Manually verify in the browser**

Use the running `vercel dev` at http://localhost:3000 (or start with `npx vercel dev --listen 3000 --yes`). Click a mainstream laptop (e.g. a Lenovo Legion or Dell): expected a Specifications section with CPU/GPU/RAM/Storage/Display/OS/Weight/Battery rows. Click an Aftershock laptop: expected only the rows it has (CPU, RAM, OS, Weight) — missing rows absent, not empty. If the API response predates Task 1 (in-process memo), restart `vercel dev` first.

- [ ] **Step 4: Commit**

```bash
git add src/components/ProductDetail.jsx
git commit -m "Show real product specifications in the detail view"
```
