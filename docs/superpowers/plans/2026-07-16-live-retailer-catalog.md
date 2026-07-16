# Live Retailer Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Surface Advisor's hardcoded Microsoft Surface catalog (`src/data/products.js`) with a live catalog fetched from JB Hi-Fi's public products.json API, cached in Vercel KV, and consumed by both the product browsing UI and the AI advisor chat.

**Architecture:** New server-side modules under `api/lib/` fetch a fixed list of JB Hi-Fi collection handles, normalize the raw Shopify product JSON into the shape the existing React components already expect, and cache the merged result as a single Vercel KV entry (whole-catalog caching, not per-query — the catalog is small, ~8 products today). `api/search-products.js` serves this catalog to the frontend; `api/recommend.js` is updated to search the same catalog instead of a local array. The frontend fetches once on mount and keeps its existing client-side filtering (`src/utils/filterProducts.js`) unchanged.

**Tech Stack:** React 19 + Vite (frontend), Vercel serverless functions (`api/*.js`), `@vercel/kv` (Upstash Redis) for caching, Vitest for unit tests of the pure normalization/derivation logic.

## Global Constraints

- Design spec: `docs/superpowers/specs/2026-07-16-live-retailer-catalog-design.md` — every task below implements a specific section of it.
- Product IDs are JB Hi-Fi handles (strings), never integers. Any code comparing/parsing product IDs as numbers is a bug.
- The `Product` shape (see spec's "Data flow per search" section) matches existing component field access exactly: `proc`, `ram`, `stor`, `disp` are top-level scalars (not nested), `specs` is a `string[]` of chip labels, `imageUrl` (not `image`) holds the image URL — these names come from what `ProductCard.jsx`, `ProductDetail.jsx`, and `ComparePanel.jsx` already read.
- `src/data/bundles.js` (Microsoft 365 software bundles) is explicitly out of scope and must not be touched.
- No scraping/HTML parsing, no headless browsers, no anti-bot bypass — only the documented `GET /collections/{handle}/products.json` endpoint.
- Weight, battery life, and the per-product "Advisor note" text are dropped entirely (see spec's Frontend changes section) — do not attempt to synthesize substitutes for them.

---

### Task 1: Add Vitest test tooling

**Files:**
- Modify: `package.json`
- Create: `vitest.config.js`

**Interfaces:**
- Produces: `npm test` command, usable by every subsequent task that writes unit tests.

- [ ] **Step 1: Install vitest as a dev dependency**

Run: `npm install --save-dev vitest`

- [ ] **Step 2: Add a vitest config**

Create `vitest.config.js`:

```js
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
  },
});
```

- [ ] **Step 3: Add the test script to package.json**

In `package.json`, add to `"scripts"`:

```json
"test": "vitest run"
```

The full `scripts` block becomes:

```json
"scripts": {
  "dev": "vite",
  "build": "npx vite build",
  "preview": "vite preview",
  "test": "vitest run"
},
```

- [ ] **Step 4: Verify the test runner works with no tests yet**

Run: `npm test`
Expected: Vitest reports "No test files found" (or similar) and exits without error — confirms the runner is wired up correctly before any test files exist.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json vitest.config.js
git commit -m "Add Vitest test tooling"
```

---

### Task 2: JB Hi-Fi collection fetch client

**Files:**
- Create: `api/lib/jbhifi.js`
- Test: `api/lib/jbhifi.test.js`

**Interfaces:**
- Produces: `fetchCollection(handle: string): Promise<RawShopifyProduct[]>` — used by Task 5 (`catalog.js`).
- `RawShopifyProduct` is the raw JSON shape from JB Hi-Fi (see spec): `{ title, handle, vendor, product_type, tags, body_html, variants: [{ price, available }], images: [{ src }] }`.

- [ ] **Step 1: Write the failing test**

Create `api/lib/jbhifi.test.js`:

```js
import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchCollection } from "./jbhifi.js";

describe("fetchCollection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the products array from a successful response", async () => {
    const mockProducts = [{ title: "Test Laptop", handle: "test-laptop" }];
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ products: mockProducts }),
    });

    const result = await fetchCollection("hot-deals-on-laptops");

    expect(result).toEqual(mockProducts);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://www.jbhifi.com.au/collections/hot-deals-on-laptops/products.json?limit=250",
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it("returns an empty array when the response has no products field", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });

    const result = await fetchCollection("empty-collection");

    expect(result).toEqual([]);
  });

  it("throws when the HTTP response is not ok", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 });

    await expect(fetchCollection("missing-collection")).rejects.toThrow(
      'JB Hi-Fi collection fetch failed for "missing-collection": HTTP 404'
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- api/lib/jbhifi.test.js`
Expected: FAIL with "Cannot find module './jbhifi.js'" or similar

- [ ] **Step 3: Write the implementation**

Create `api/lib/jbhifi.js`:

```js
const BASE_URL = "https://www.jbhifi.com.au";

export async function fetchCollection(handle) {
  const res = await fetch(`${BASE_URL}/collections/${handle}/products.json?limit=250`, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; SurfaceAdvisorBot/1.0)" },
  });

  if (!res.ok) {
    throw new Error(`JB Hi-Fi collection fetch failed for "${handle}": HTTP ${res.status}`);
  }

  const data = await res.json();
  return data.products ?? [];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- api/lib/jbhifi.test.js`
Expected: PASS, 3 tests passing

- [ ] **Step 5: Commit**

```bash
git add api/lib/jbhifi.js api/lib/jbhifi.test.js
git commit -m "Add JB Hi-Fi collection fetch client"
```

---

### Task 3: Normalize raw JB Hi-Fi products into the app's Product shape

**Files:**
- Create: `api/lib/normalize.js`
- Test: `api/lib/normalize.test.js`

**Interfaces:**
- Consumes: `RawShopifyProduct` shape from Task 2.
- Produces:
  - `isLaptopProduct(rawProduct): boolean`
  - `classifyCategory(title: string): "Laptop" | "2-in-1"`
  - `inferUses(price: number): string[]`
  - `parseSpecsFromTitle(title: string): { proc?, ram?, stor?, disp? }`
  - `normalizeProduct(rawProduct): Product | null` — used by Task 5 (`catalog.js`). Returns `null` if `isLaptopProduct` is false.
  - `Product` shape: `{ id, name, price, imageUrl, url, retailer, brand, cat, uses, inStock, proc, ram, stor, disp, specs }`

This task is tested against the 8 real product titles confirmed live from JB Hi-Fi during design (see spec's "Result: 8 unique, real, live products today" table) — these are real fixtures, not synthetic examples.

- [ ] **Step 1: Write the failing tests**

Create `api/lib/normalize.test.js`:

```js
import { describe, it, expect } from "vitest";
import {
  isLaptopProduct,
  classifyCategory,
  inferUses,
  parseSpecsFromTitle,
  normalizeProduct,
} from "./normalize.js";

const FIXTURES = {
  surfaceLaptop: {
    title: "Microsoft Surface Laptop 13.8-inch Snapdragon X2 Elite 512GB/16GB Black (8th Edition)",
    handle: "microsoft-surface-laptop-13-8-inch-snapdragon-x2-elite-512gb-16gb-black-8th-edition",
    vendor: "MICROSOFT",
    product_type: "COMPUTERS",
    tags: ["Brand:Microsoft", "InStock"],
    variants: [{ price: "2399.00", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/840572.jpg" }],
  },
  surfacePro: {
    title: "Microsoft Surface Pro 13-inch Snapdragon X2 Plus 512GB/16GB Black (12th Edition)",
    handle: "microsoft-surface-pro-13-inch-snapdragon-x2-plus-512gb-16gb-black-12th-edition",
    vendor: "MICROSOFT",
    product_type: "COMPUTERS",
    tags: ["Brand:Microsoft", "InStock"],
    variants: [{ price: "2349.00", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/surfacepro.jpg" }],
  },
  hpChromebook: {
    title: 'HP 14a-nf0007TU 14" HD Chromebook Laptop (Intel N100)[64GB]',
    handle: "hp-14a-nf0007tu-14-hd-chromebook-laptop-intel-n10064gb",
    vendor: "HP",
    product_type: "COMPUTERS",
    tags: ["Brand:Hp", "InStock"],
    variants: [{ price: "299.00", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/hp14a.jpg" }],
  },
  lenovoDuet: {
    title: 'Lenovo Duet 11" WUXGA Chromebook Laptop (MTK838)[128GB]',
    handle: "lenovo-duet-11-wuxga-chromebook-laptop-mtk838128gb",
    vendor: "LENOVO",
    product_type: "COMPUTERS",
    tags: ["Brand:Lenovo", "InStock"],
    variants: [{ price: "399.00", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/duet.jpg" }],
  },
  ideapad: {
    title: 'Lenovo IdeaPad Slim 3 14" HD Chromebook Laptop (128GB)',
    handle: "lenovo-ideapad-slim-3-14-hd-chromebook-laptop-128gb",
    vendor: "LENOVO",
    product_type: "COMPUTERS",
    tags: ["Brand:Lenovo", "InStock"],
    variants: [{ price: "399.00", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/ideapad.jpg" }],
  },
  hp15a: {
    title: 'HP 15a-nb0009TU 15.6" Full HD Chromebook Laptop with Gemini (128GB)[Intel i3]',
    handle: "hp-15a-nb0009tu-15-6-full-hd-chromebook-laptop-with-gemini-128gbintel-i3",
    vendor: "HP",
    product_type: "COMPUTERS",
    tags: ["Brand:Hp", "InStock"],
    variants: [{ price: "599.00", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/hp15a.jpg" }],
  },
  yoga5: {
    title: 'Lenovo Yoga 7 EVO 14" WUXGA 2-in-1 OLED Laptop (Intel Core Ultra 5)[512GB]',
    handle: "lenovo-yoga-7-evo-14-wuxga-2-in-1-oled-laptop-intel-core-ultra-5512gb",
    vendor: "LENOVO - YOGA",
    product_type: "COMPUTERS",
    tags: ["Brand:Lenovo", "InStock"],
    variants: [{ price: "1299.00", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/yoga5.jpg" }],
  },
  yoga7: {
    title: 'Lenovo Yoga 7 EVO 14" 2.8K 2-in-1 AI PC Laptop (Intel Core Ultra 7-155H)[1TB]',
    handle: "lenovo-yoga-7-evo-14-2-8k-2-in-1-ai-pc-laptop-intel-core-ultra-7-155h1tb",
    vendor: "LENOVO - YOGA",
    product_type: "COMPUTERS",
    tags: ["Brand:Lenovo", "InStock"],
    variants: [{ price: "1799.00", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/yoga7.jpg" }],
  },
  nonLaptop: {
    title: "Maisto Licensed 1:18 Scale Dodge Challenger Concept 2006 Diecast Model Car Blue",
    handle: "maisto-diecast-car",
    vendor: "MAISTO",
    product_type: "MOVIES",
    tags: ["Brand:Maisto", "InStock"],
    variants: [{ price: "88.59", available: true }],
    images: [{ src: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/car.jpg" }],
  },
};

describe("isLaptopProduct", () => {
  it("returns true for all 8 known live laptop titles", () => {
    const laptopKeys = [
      "surfaceLaptop", "surfacePro", "hpChromebook", "lenovoDuet",
      "ideapad", "hp15a", "yoga5", "yoga7",
    ];
    for (const key of laptopKeys) {
      expect(isLaptopProduct(FIXTURES[key])).toBe(true);
    }
  });

  it("returns false for a non-laptop product", () => {
    expect(isLaptopProduct(FIXTURES.nonLaptop)).toBe(false);
  });
});

describe("classifyCategory", () => {
  it("classifies Surface Pro as 2-in-1", () => {
    expect(classifyCategory(FIXTURES.surfacePro.title)).toBe("2-in-1");
  });

  it("classifies titles containing '2-in-1' as 2-in-1", () => {
    expect(classifyCategory(FIXTURES.yoga5.title)).toBe("2-in-1");
    expect(classifyCategory(FIXTURES.yoga7.title)).toBe("2-in-1");
  });

  it("classifies everything else as Laptop", () => {
    expect(classifyCategory(FIXTURES.surfaceLaptop.title)).toBe("Laptop");
    expect(classifyCategory(FIXTURES.hpChromebook.title)).toBe("Laptop");
  });
});

describe("inferUses", () => {
  it("tags cheap devices as personal/school", () => {
    expect(inferUses(299)).toEqual(["personal", "school"]);
    expect(inferUses(900)).toEqual(["personal", "school"]);
  });

  it("tags mid-range devices as all three", () => {
    expect(inferUses(1299)).toEqual(["personal", "school", "business"]);
    expect(inferUses(1800)).toEqual(["personal", "school", "business"]);
  });

  it("tags expensive devices as business", () => {
    expect(inferUses(2399)).toEqual(["business"]);
  });
});

describe("parseSpecsFromTitle", () => {
  it("parses the Surface Laptop title (combo storage/ram pattern)", () => {
    expect(parseSpecsFromTitle(FIXTURES.surfaceLaptop.title)).toEqual({
      disp: '13.8"',
      stor: "512GB",
      ram: "16GB",
      proc: "Snapdragon X2 Elite",
    });
  });

  it("parses the Surface Pro title", () => {
    expect(parseSpecsFromTitle(FIXTURES.surfacePro.title)).toEqual({
      disp: '13"',
      stor: "512GB",
      ram: "16GB",
      proc: "Snapdragon X2 Plus",
    });
  });

  it("parses a title with bracketed storage and no ram", () => {
    expect(parseSpecsFromTitle(FIXTURES.hpChromebook.title)).toEqual({
      disp: '14"',
      stor: "64GB",
      proc: "Intel N100",
    });
  });

  it("parses a title with an MTK processor", () => {
    expect(parseSpecsFromTitle(FIXTURES.lenovoDuet.title)).toEqual({
      disp: '11"',
      stor: "128GB",
      proc: "MTK838",
    });
  });

  it("parses a title with no processor mentioned", () => {
    expect(parseSpecsFromTitle(FIXTURES.ideapad.title)).toEqual({
      disp: '14"',
      stor: "128GB",
    });
  });

  it("parses a title with a trailing bracketed processor", () => {
    expect(parseSpecsFromTitle(FIXTURES.hp15a.title)).toEqual({
      disp: '15.6"',
      stor: "128GB",
      proc: "Intel i3",
    });
  });

  it("parses a title with Intel Core Ultra and decimal display size ambiguity", () => {
    expect(parseSpecsFromTitle(FIXTURES.yoga5.title)).toEqual({
      disp: '14"',
      stor: "512GB",
      proc: "Intel Core Ultra 5",
    });
  });

  it("parses a title with a hyphenated processor suffix and TB storage", () => {
    expect(parseSpecsFromTitle(FIXTURES.yoga7.title)).toEqual({
      disp: '14"',
      stor: "1TB",
      proc: "Intel Core Ultra 7-155H",
    });
  });
});

describe("normalizeProduct", () => {
  it("maps a raw product to the Product shape", () => {
    expect(normalizeProduct(FIXTURES.surfaceLaptop)).toEqual({
      id: "microsoft-surface-laptop-13-8-inch-snapdragon-x2-elite-512gb-16gb-black-8th-edition",
      name: "Microsoft Surface Laptop 13.8-inch Snapdragon X2 Elite 512GB/16GB Black (8th Edition)",
      price: 2399,
      imageUrl: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/840572.jpg",
      url: "https://www.jbhifi.com.au/products/microsoft-surface-laptop-13-8-inch-snapdragon-x2-elite-512gb-16gb-black-8th-edition",
      retailer: "JB Hi-Fi",
      brand: "MICROSOFT",
      cat: "Laptop",
      uses: ["business"],
      inStock: true,
      disp: '13.8"',
      stor: "512GB",
      ram: "16GB",
      proc: "Snapdragon X2 Elite",
      specs: ['13.8" display', "Snapdragon X2 Elite", "16GB RAM", "512GB"],
    });
  });

  it("returns null for a non-laptop product", () => {
    expect(normalizeProduct(FIXTURES.nonLaptop)).toBeNull();
  });

  it("marks a product without the InStock tag as out of stock", () => {
    const outOfStock = { ...FIXTURES.hpChromebook, tags: ["Brand:Hp"] };
    expect(normalizeProduct(outOfStock).inStock).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- api/lib/normalize.test.js`
Expected: FAIL with "Cannot find module './normalize.js'"

- [ ] **Step 3: Write the implementation**

Create `api/lib/normalize.js`:

```js
const LAPTOP_KEYWORDS_RE = /laptop|notebook|chromebook|2-in-1|surface pro/i;
const TWO_IN_ONE_RE = /2-in-1|detachable|surface pro/i;

const DISPLAY_RE = /(\d{1,2}(?:\.\d)?)-?(?:inch|")/i;
const STORAGE_RAM_COMBO_RE = /(\d{2,4})\s?GB\/(\d{1,3})\s?GB/i;
const BRACKETED_CAPACITY_RE = /[[(](\d{1,4}\s?(?:GB|TB))[\])]/i;
const PROCESSOR_RE =
  /(Snapdragon\s+X\d?\s*(?:Plus|Elite)?|Intel\s+(?:Core\s+)?(?:Ultra\s+)?[\w-]+|MTK\d+|AMD\s+Ryzen\s+\d+\s*\w*)/i;

export function isLaptopProduct(rawProduct) {
  return LAPTOP_KEYWORDS_RE.test(rawProduct.title);
}

export function classifyCategory(title) {
  return TWO_IN_ONE_RE.test(title) ? "2-in-1" : "Laptop";
}

export function inferUses(price) {
  if (price <= 900) return ["personal", "school"];
  if (price <= 1800) return ["personal", "school", "business"];
  return ["business"];
}

export function parseSpecsFromTitle(title) {
  const specs = {};

  const displayMatch = title.match(DISPLAY_RE);
  if (displayMatch) specs.disp = `${displayMatch[1]}"`;

  const comboMatch = title.match(STORAGE_RAM_COMBO_RE);
  if (comboMatch) {
    specs.stor = `${comboMatch[1]}GB`;
    specs.ram = `${comboMatch[2]}GB`;
  } else {
    const capacityMatch = title.match(BRACKETED_CAPACITY_RE);
    if (capacityMatch) specs.stor = capacityMatch[1].replace(/\s+/g, "");
  }

  const procMatch = title.match(PROCESSOR_RE);
  if (procMatch) specs.proc = procMatch[1].trim();

  return specs;
}

function buildSpecChips({ disp, proc, ram, stor }) {
  const chips = [];
  if (disp) chips.push(`${disp} display`);
  if (proc) chips.push(proc);
  if (ram) chips.push(`${ram} RAM`);
  if (stor) chips.push(stor);
  return chips;
}

export function normalizeProduct(rawProduct) {
  if (!isLaptopProduct(rawProduct)) return null;

  const price = Number(rawProduct.variants?.[0]?.price ?? 0);
  const parsedSpecs = parseSpecsFromTitle(rawProduct.title);

  return {
    id: rawProduct.handle,
    name: rawProduct.title,
    price,
    imageUrl: rawProduct.images?.[0]?.src ?? null,
    url: `https://www.jbhifi.com.au/products/${rawProduct.handle}`,
    retailer: "JB Hi-Fi",
    brand: rawProduct.vendor ?? "Unknown",
    cat: classifyCategory(rawProduct.title),
    uses: inferUses(price),
    inStock: (rawProduct.tags ?? []).includes("InStock"),
    ...parsedSpecs,
    specs: buildSpecChips(parsedSpecs),
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- api/lib/normalize.test.js`
Expected: PASS, all tests passing

- [ ] **Step 5: Commit**

```bash
git add api/lib/normalize.js api/lib/normalize.test.js
git commit -m "Add JB Hi-Fi product normalization with real-fixture tests"
```

---

### Task 4: Vercel KV cache wrapper

**Files:**
- Create: `api/lib/cache.js`
- Test: `api/lib/cache.test.js`

**Interfaces:**
- Produces: `getCached(key: string): Promise<any | null>`, `setCached(key: string, value: any, ttlSeconds: number): Promise<void>` — used by Task 5 (`catalog.js`).
- Both functions no-op gracefully (return `null` / do nothing) when `KV_REST_API_URL` / `KV_REST_API_TOKEN` env vars aren't set, so local dev works before Vercel KV is provisioned (provisioning happens in Task 17).

- [ ] **Step 1: Install @vercel/kv**

Run: `npm install @vercel/kv`

- [ ] **Step 2: Write the failing tests**

Create `api/lib/cache.test.js`:

```js
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockKv = { get: vi.fn(), set: vi.fn() };
vi.mock("@vercel/kv", () => ({ kv: mockKv }));

describe("cache", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns null from getCached when KV env vars are not set", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    vi.resetModules();
    const { getCached } = await import("./cache.js");

    const result = await getCached("some-key");

    expect(result).toBeNull();
    expect(mockKv.get).not.toHaveBeenCalled();
  });

  it("no-ops setCached when KV env vars are not set", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    vi.resetModules();
    const { setCached } = await import("./cache.js");

    await setCached("some-key", { a: 1 }, 60);

    expect(mockKv.set).not.toHaveBeenCalled();
  });

  it("reads through @vercel/kv when configured", async () => {
    process.env.KV_REST_API_URL = "https://example.kv";
    process.env.KV_REST_API_TOKEN = "token";
    vi.resetModules();
    mockKv.get.mockResolvedValue({ cached: true });
    const { getCached } = await import("./cache.js");

    const result = await getCached("some-key");

    expect(result).toEqual({ cached: true });
    expect(mockKv.get).toHaveBeenCalledWith("some-key");
  });

  it("writes through @vercel/kv with a TTL when configured", async () => {
    process.env.KV_REST_API_URL = "https://example.kv";
    process.env.KV_REST_API_TOKEN = "token";
    vi.resetModules();
    const { setCached } = await import("./cache.js");

    await setCached("some-key", { a: 1 }, 3600);

    expect(mockKv.set).toHaveBeenCalledWith("some-key", { a: 1 }, { ex: 3600 });
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test -- api/lib/cache.test.js`
Expected: FAIL with "Cannot find module './cache.js'"

- [ ] **Step 4: Write the implementation**

Create `api/lib/cache.js`:

```js
import { kv } from "@vercel/kv";

function isConfigured() {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

export async function getCached(key) {
  if (!isConfigured()) return null;
  try {
    return await kv.get(key);
  } catch (err) {
    console.error("Cache read failed:", err.message);
    return null;
  }
}

export async function setCached(key, value, ttlSeconds) {
  if (!isConfigured()) return;
  try {
    await kv.set(key, value, { ex: ttlSeconds });
  } catch (err) {
    console.error("Cache write failed:", err.message);
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test -- api/lib/cache.test.js`
Expected: PASS, all tests passing

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json api/lib/cache.js api/lib/cache.test.js
git commit -m "Add Vercel KV cache wrapper with graceful local-dev fallback"
```

---

### Task 5: Catalog orchestration (fetch all collections, normalize, cache)

**Files:**
- Create: `api/lib/catalog.js`
- Test: `api/lib/catalog.test.js`

**Interfaces:**
- Consumes: `fetchCollection` (Task 2), `normalizeProduct` (Task 3), `getCached`/`setCached` (Task 4).
- Produces: `getCatalog(): Promise<Product[]>` — used by Task 6 (`search-products.js`) and Task 7 (`recommend.js`).

- [ ] **Step 1: Write the failing tests**

Create `api/lib/catalog.test.js`:

```js
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./jbhifi.js", () => ({ fetchCollection: vi.fn() }));
vi.mock("./cache.js", () => ({ getCached: vi.fn(), setCached: vi.fn() }));

import { fetchCollection } from "./jbhifi.js";
import { getCached, setCached } from "./cache.js";
import { getCatalog } from "./catalog.js";

const LAPTOP_A = {
  title: "Test Laptop A 14-inch Intel N100 256GB",
  handle: "test-laptop-a",
  vendor: "TESTBRAND",
  tags: ["InStock"],
  variants: [{ price: "999.00" }],
  images: [{ src: "https://example.com/a.jpg" }],
};

const NON_LAPTOP = {
  title: "Random Toy Car",
  handle: "toy-car",
  vendor: "TOYCO",
  tags: ["InStock"],
  variants: [{ price: "20.00" }],
  images: [{ src: "https://example.com/toy.jpg" }],
};

describe("getCatalog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the cached catalog on a cache hit without fetching", async () => {
    getCached.mockResolvedValue([{ id: "cached-product" }]);

    const result = await getCatalog();

    expect(result).toEqual([{ id: "cached-product" }]);
    expect(fetchCollection).not.toHaveBeenCalled();
  });

  it("fetches all collections, normalizes, dedupes, and caches on a cache miss", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection.mockResolvedValue([LAPTOP_A, NON_LAPTOP]);

    const result = await getCatalog();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("test-laptop-a");
    expect(setCached).toHaveBeenCalledWith(
      "jbhifi:catalog",
      expect.any(Array),
      expect.any(Number)
    );
  });

  it("de-duplicates products that appear in more than one collection", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection.mockResolvedValue([LAPTOP_A]);

    const result = await getCatalog();

    const ids = result.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("returns results from collections that succeed even if others fail", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection
      .mockResolvedValueOnce([LAPTOP_A])
      .mockRejectedValue(new Error("network error"));

    const result = await getCatalog();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("test-laptop-a");
  });

  it("does not cache an empty result", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection.mockRejectedValue(new Error("network error"));

    const result = await getCatalog();

    expect(result).toEqual([]);
    expect(setCached).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- api/lib/catalog.test.js`
Expected: FAIL with "Cannot find module './catalog.js'"

- [ ] **Step 3: Write the implementation**

Create `api/lib/catalog.js`:

```js
import { fetchCollection } from "./jbhifi.js";
import { normalizeProduct } from "./normalize.js";
import { getCached, setCached } from "./cache.js";

const CACHE_KEY = "jbhifi:catalog";
const CACHE_TTL_SECONDS = 8 * 60 * 60;

const COLLECTION_HANDLES = [
  "computers-tablets",
  "hot-deals-on-laptops",
  "hot-deals-on-lenovo-laptops",
  "hot-deals-on-dell-laptops",
  "hot-deals-on-hp-envy-laptops",
  "hot-deals-on-lenovo-and-msi-laptops",
  "hot-deals-on-microsoft-surface-laptops",
  "hot-deals-on-microsoft-surface-laptop-4",
  "hot-deals-on-msi-gaming-laptops",
  "deals-on-gaming-laptops",
  "amd-ryzen-laptops",
  "hot-deals-on-2-in-1-laptops",
  "hot-deals-on-notebook-computers",
  "extended-range-gaming-pcs-and-laptops",
  "home-office-essentials-computers-and-laptops",
];

export async function getCatalog() {
  const cached = await getCached(CACHE_KEY);
  if (cached) return cached;

  const results = await Promise.allSettled(COLLECTION_HANDLES.map(fetchCollection));

  const seenHandles = new Set();
  const rawProducts = [];
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    for (const rawProduct of result.value) {
      if (seenHandles.has(rawProduct.handle)) continue;
      seenHandles.add(rawProduct.handle);
      rawProducts.push(rawProduct);
    }
  }

  const products = rawProducts.map(normalizeProduct).filter(Boolean);

  if (products.length > 0) {
    await setCached(CACHE_KEY, products, CACHE_TTL_SECONDS);
  }

  return products;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- api/lib/catalog.test.js`
Expected: PASS, all tests passing

- [ ] **Step 5: Commit**

```bash
git add api/lib/catalog.js api/lib/catalog.test.js
git commit -m "Add catalog orchestration: fetch, normalize, dedupe, cache"
```

---

### Task 6: `/api/search-products` endpoint

**Files:**
- Create: `api/search-products.js`

**Interfaces:**
- Consumes: `getCatalog` (Task 5).
- Produces: `GET /api/search-products` → `{ products: Product[], error: boolean }`. Used by Task 8 (`src/utils/api.js`).

No unit test for this file — it's a thin HTTP handler wrapping `getCatalog`, which is already covered by Task 5's tests. Verified via the manual end-to-end check in Task 17.

- [ ] **Step 1: Write the endpoint**

Create `api/search-products.js`:

```js
import { getCatalog } from "./lib/catalog.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  try {
    const products = await getCatalog();
    res.json({ products, error: false });
  } catch (err) {
    console.error("search-products error:", err);
    res.status(200).json({ products: [], error: true });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add api/search-products.js
git commit -m "Add /api/search-products endpoint"
```

---

### Task 7: Update `/api/recommend` to use the live catalog

**Files:**
- Modify: `api/recommend.js`

**Interfaces:**
- Consumes: `getCatalog` (Task 5).

- [ ] **Step 1: Replace the static products import and searchProducts function**

In `api/recommend.js`, replace:

```js
import Anthropic from "@anthropic-ai/sdk";
import { products } from "../src/data/products.js";
```

with:

```js
import Anthropic from "@anthropic-ai/sdk";
import { getCatalog } from "./lib/catalog.js";
```

- [ ] **Step 2: Update the SYSTEM prompt wording**

Replace the `SYSTEM` constant's content (the "You are a friendly Microsoft Surface sales advisor..." line) with:

```js
const SYSTEM = `You are a friendly laptop sales advisor helping retail staff recommend devices to customers, using JB Hi-Fi's live catalog.

When a customer describes their needs, use the search_products tool to find matching devices from the catalog.
Then recommend 2-3 specific products with clear, concise reasoning tailored to their situation.
Always mention the price (in AUD) and key specs that matter for their use case.

After mentioning each product by name, append [product:ID] immediately (e.g. "Lenovo Yoga 7 EVO [product:lenovo-yoga-7-evo-14-wuxga-2-in-1-oled-laptop-intel-core-ultra-5512gb]").
This marker is stripped before display — it is used to show a product card. Include it for every product you recommend.

Keep responses concise and helpful. Focus on why each device fits the customer's specific needs.`;
```

- [ ] **Step 3: Make searchProducts async and source from the live catalog**

Replace:

```js
function searchProducts({ use_case, budget_max, category, prefer_compact }) {
  let results = [...products];
```

with:

```js
async function searchProducts({ use_case, budget_max, category, prefer_compact }) {
  const catalog = await getCatalog();
  let results = [...catalog];
```

- [ ] **Step 4: Drop the removed `bat` field from the tool's return shape**

In the same function, replace the `return results.map(...)` block:

```js
  return results.map((p) => ({
    id: p.id,
    name: p.name,
    price: p.price,
    cat: p.cat,
    proc: p.proc,
    ram: p.ram,
    stor: p.stor,
    disp: p.disp,
    bat: p.bat,
    uses: p.uses,
    why: p.why,
  }));
```

with:

```js
  return results.map((p) => ({
    id: p.id,
    name: p.name,
    price: p.price,
    cat: p.cat,
    proc: p.proc,
    ram: p.ram,
    stor: p.stor,
    disp: p.disp,
    uses: p.uses,
  }));
```

- [ ] **Step 5: Await the now-async searchProducts call in the tool loop**

Replace:

```js
      if (toolBlock.name === "search_products") {
        toolResult = JSON.stringify(searchProducts(toolBlock.input));
      }
```

with:

```js
      if (toolBlock.name === "search_products") {
        toolResult = JSON.stringify(await searchProducts(toolBlock.input));
      }
```

- [ ] **Step 6: Fix the product-ID marker regex to handle string handles instead of integers**

Replace:

```js
    const recommendedIds = [...rawReply.matchAll(/\[product:(\d+)\]/g)].map((m) => parseInt(m[1]));
    const reply = rawReply.replace(/\[product:\d+\]/g, "").trim();
```

with:

```js
    const recommendedIds = [...rawReply.matchAll(/\[product:([\w-]+)\]/g)].map((m) => m[1]);
    const reply = rawReply.replace(/\[product:[\w-]+\]/g, "").trim();
```

- [ ] **Step 7: Manually verify the endpoint still responds**

Run: `npm run dev` in one terminal, and in another:
```bash
curl -X POST http://localhost:5173/api/recommend -H "Content-Type: application/json" -d "{\"message\":\"laptop for a student under $1000\"}"
```
Expected: If running via `vite dev` alone this route 404s (Vite doesn't serve `/api`) — this is expected; full `/api` verification happens in Task 17 via `vercel dev`. For now, confirm the file has no syntax errors:

Run: `node --check api/recommend.js`
Expected: no output (exit code 0)

- [ ] **Step 8: Commit**

```bash
git add api/recommend.js
git commit -m "Update /api/recommend to search the live JB Hi-Fi catalog"
```

---

### Task 8: Frontend API client

**Files:**
- Create: `src/utils/api.js`
- Test: `src/utils/api.test.js`

**Interfaces:**
- Produces: `fetchProducts(): Promise<Product[]>` — used by Task 12 (`App.jsx`).

- [ ] **Step 1: Write the failing tests**

Create `src/utils/api.test.js`:

```js
import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchProducts } from "./api.js";

describe("fetchProducts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the products array on success", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ products: [{ id: "a" }], error: false }),
    });

    const result = await fetchProducts();

    expect(result).toEqual([{ id: "a" }]);
    expect(global.fetch).toHaveBeenCalledWith("/api/search-products");
  });

  it("throws when the response is not ok", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });

    await expect(fetchProducts()).rejects.toThrow("HTTP 500");
  });

  it("throws when the API reports an error flag", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ products: [], error: true }),
    });

    await expect(fetchProducts()).rejects.toThrow("JB Hi-Fi catalog unavailable");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/utils/api.test.js`
Expected: FAIL with "Cannot find module './api.js'"

- [ ] **Step 3: Write the implementation**

Create `src/utils/api.js`:

```js
export async function fetchProducts() {
  const res = await fetch("/api/search-products");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const data = await res.json();
  if (data.error) throw new Error("JB Hi-Fi catalog unavailable");

  return data.products;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/utils/api.test.js`
Expected: PASS, all tests passing

- [ ] **Step 5: Commit**

```bash
git add src/utils/api.js src/utils/api.test.js
git commit -m "Add frontend API client for the live product catalog"
```

---

### Task 9: Derive filter options from the live catalog

**Files:**
- Create: `src/utils/deriveFilterOptions.js`
- Test: `src/utils/deriveFilterOptions.test.js`

**Interfaces:**
- Produces: `deriveFilterOptions(products: Product[]): { brands: string[], rams: string[] }` — used by Task 12 (`App.jsx`).

- [ ] **Step 1: Write the failing tests**

Create `src/utils/deriveFilterOptions.test.js`:

```js
import { describe, it, expect } from "vitest";
import { deriveFilterOptions } from "./deriveFilterOptions.js";

describe("deriveFilterOptions", () => {
  it("returns unique sorted brands and rams from the product list", () => {
    const products = [
      { brand: "LENOVO", ram: "16GB" },
      { brand: "HP", ram: "8GB" },
      { brand: "LENOVO", ram: "16GB" },
      { brand: "MICROSOFT", ram: undefined },
    ];

    const result = deriveFilterOptions(products);

    expect(result.brands).toEqual(["HP", "LENOVO", "MICROSOFT"]);
    expect(result.rams).toEqual(["8GB", "16GB"]);
  });

  it("returns empty arrays for an empty product list", () => {
    expect(deriveFilterOptions([])).toEqual({ brands: [], rams: [] });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/utils/deriveFilterOptions.test.js`
Expected: FAIL with "Cannot find module './deriveFilterOptions.js'"

- [ ] **Step 3: Write the implementation**

Create `src/utils/deriveFilterOptions.js`:

```js
export function deriveFilterOptions(products) {
  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))].sort();
  const rams = [...new Set(products.map((p) => p.ram).filter(Boolean))].sort(
    (a, b) => parseInt(a, 10) - parseInt(b, 10)
  );
  return { brands, rams };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/utils/deriveFilterOptions.test.js`
Expected: PASS, all tests passing

- [ ] **Step 5: Commit**

```bash
git add src/utils/deriveFilterOptions.js src/utils/deriveFilterOptions.test.js
git commit -m "Add deriveFilterOptions for dynamic brand/RAM filter chips"
```

---

### Task 10: Trim static filter options to USES and CATEGORIES only

**Files:**
- Modify: `src/data/filterOptions.js`

**Interfaces:**
- Produces: `USES`, `CATEGORIES` exports only. `BRANDS` and `RAMS` are removed — Task 11 replaces their usage with props derived by Task 9.

- [ ] **Step 1: Remove BRANDS and RAMS**

Replace the full contents of `src/data/filterOptions.js`:

```js
export const USES = ["School", "Personal", "Business"];
export const CATEGORIES = ["Laptop", "2-in-1"];
```

(Note: `"Tablet"` is removed from `CATEGORIES` — `classifyCategory` in Task 3 only ever produces `"Laptop"` or `"2-in-1"`, so a `"Tablet"` filter chip would never match anything.)

- [ ] **Step 2: Commit**

```bash
git add src/data/filterOptions.js
git commit -m "Trim static filter options to USES and CATEGORIES"
```

(This will leave `Sidebar.jsx` importing `BRANDS`/`RAMS` that no longer exist — fixed in the next task. Committing separately keeps each commit's diff focused, per this repo's existing small-commit pattern.)

---

### Task 11: Sidebar accepts dynamic brand/RAM options as props

**Files:**
- Modify: `src/components/Sidebar.jsx`

**Interfaces:**
- Consumes: `brands: string[]`, `rams: string[]` props — supplied by Task 12 (`App.jsx`) using Task 9's `deriveFilterOptions`.

- [ ] **Step 1: Update the import and component signature**

Replace:

```js
import { BRANDS, CATEGORIES, RAMS, USES } from "../data/filterOptions";
```

with:

```js
import { CATEGORIES, USES } from "../data/filterOptions";
```

Replace:

```js
export default function Sidebar({ filters, onToggle, onPriceChange, onReset }) {
```

with:

```js
export default function Sidebar({ filters, onToggle, onPriceChange, onReset, brands, rams }) {
```

- [ ] **Step 2: Use the props instead of the removed static imports**

Replace:

```js
      <Section label="RAM">
        <div className="flex flex-wrap gap-1.5">
          {RAMS.map((ram) => (
```

with:

```js
      <Section label="RAM">
        <div className="flex flex-wrap gap-1.5">
          {rams.map((ram) => (
```

Replace:

```js
      <Section label="Brand">
        <div className="flex flex-wrap gap-1.5">
          {BRANDS.map((brand) => (
```

with:

```js
      <Section label="Brand">
        <div className="flex flex-wrap gap-1.5">
          {brands.map((brand) => (
```

- [ ] **Step 3: Commit**

```bash
git add src/components/Sidebar.jsx
git commit -m "Make Sidebar's brand/RAM filter chips data-driven"
```

---

### Task 12: App.jsx fetches the live catalog

**Files:**
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes: `fetchProducts` (Task 8), `deriveFilterOptions` (Task 9).
- Produces: passes `products` as a prop into `<AiAdvisor>` — consumed by Task 15.

- [ ] **Step 1: Replace the static products import and add fetch state**

Replace:

```js
import React, { useMemo, useRef, useState } from "react";
import Sidebar from "./components/Sidebar";
import Tabs from "./components/Tabs";
import ProductGrid from "./components/ProductGrid";
import ProductDetail from "./components/ProductDetail";
import BundleGrid from "./components/BundleGrid";
import ComparePanel from "./components/ComparePanel";
import AiAdvisor from "./components/AiAdvisor";
import { products } from "./data/products";
import { bundles } from "./data/bundles";
import { filterBundles, filterProducts, toggleArrayItem } from "./utils/filterProducts";
```

with:

```js
import React, { useEffect, useMemo, useRef, useState } from "react";
import Sidebar from "./components/Sidebar";
import Tabs from "./components/Tabs";
import ProductGrid from "./components/ProductGrid";
import ProductDetail from "./components/ProductDetail";
import BundleGrid from "./components/BundleGrid";
import ComparePanel from "./components/ComparePanel";
import AiAdvisor from "./components/AiAdvisor";
import { bundles } from "./data/bundles";
import { filterBundles, filterProducts, toggleArrayItem } from "./utils/filterProducts";
import { fetchProducts } from "./utils/api";
import { deriveFilterOptions } from "./utils/deriveFilterOptions";
```

- [ ] **Step 2: Add product/loading/error state and a fetch-on-mount effect**

Replace:

```js
export default function App() {
  const advisorRef = useRef(null);
  const [filters, setFilters] = useState(initialFilters);
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [selectedBundleId, setSelectedBundleId] = useState(null);
  const [activeTab, setActiveTab] = useState("products");
  const [compareA, setCompareA] = useState(null);
  const [compareB, setCompareB] = useState(null);

  const filteredProducts = useMemo(() => filterProducts(products, filters), [filters]);
  const filteredBundles = useMemo(() => filterBundles(bundles, filters.uses), [filters.uses]);
```

with:

```js
export default function App() {
  const advisorRef = useRef(null);
  const [filters, setFilters] = useState(initialFilters);
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [selectedBundleId, setSelectedBundleId] = useState(null);
  const [activeTab, setActiveTab] = useState("products");
  const [compareA, setCompareA] = useState(null);
  const [compareB, setCompareB] = useState(null);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState(false);

  useEffect(() => {
    fetchProducts()
      .then((fetched) => setProducts(fetched))
      .catch(() => setProductsError(true))
      .finally(() => setLoadingProducts(false));
  }, []);

  const filterOptions = useMemo(() => deriveFilterOptions(products), [products]);
  const filteredProducts = useMemo(() => filterProducts(products, filters), [products, filters]);
  const filteredBundles = useMemo(() => filterBundles(bundles, filters.uses), [filters.uses]);
```

- [ ] **Step 3: Pass the derived filter options into Sidebar**

Replace:

```js
      <Sidebar
        filters={filters}
        onToggle={handleToggleFilter}
        onPriceChange={(maxPrice) => setFilters((current) => ({ ...current, maxPrice }))}
        onReset={resetFilters}
      />
```

with:

```js
      <Sidebar
        filters={filters}
        onToggle={handleToggleFilter}
        onPriceChange={(maxPrice) => setFilters((current) => ({ ...current, maxPrice }))}
        onReset={resetFilters}
        brands={filterOptions.brands}
        rams={filterOptions.rams}
      />
```

- [ ] **Step 4: Show loading/error state, and pass products into AiAdvisor**

Replace:

```js
        {activeTab === "products" && (
          <>
            <div className="mb-3 flex items-center justify-between">
```

with:

```js
        {loadingProducts && (
          <div className="py-10 text-center text-sm text-slate-500">Loading live JB Hi-Fi catalog…</div>
        )}

        {!loadingProducts && productsError && (
          <div className="py-10 text-center text-sm text-red-600">
            Couldn't load the product catalog. Please refresh the page.
          </div>
        )}

        {!loadingProducts && !productsError && activeTab === "products" && (
          <>
            <div className="mb-3 flex items-center justify-between">
```

And replace the closing of that same block:

```js
            <ProductDetail
              product={selectedProduct}
              selectedBundle={selectedBundle}
              onClose={() => setSelectedProductId(null)}
            />
          </>
        )}

        {activeTab === "bundles" && (
```

with:

```js
            <ProductDetail
              product={selectedProduct}
              selectedBundle={selectedBundle}
              onClose={() => setSelectedProductId(null)}
            />
          </>
        )}

        {!loadingProducts && !productsError && activeTab === "bundles" && (
```

And:

```js
        {activeTab === "compare" && (
          <ComparePanel
```

with:

```js
        {!loadingProducts && !productsError && activeTab === "compare" && (
          <ComparePanel
```

Finally, replace:

```js
      <AiAdvisor
        ref={advisorRef}
        onSelectProduct={(id) => {
          setSelectedProductId(id);
          setActiveTab("products");
        }}
      />
```

with:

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

- [ ] **Step 5: Manually verify in the browser**

Run: `npm run dev`, open the printed local URL.
Expected: page shows "Loading live JB Hi-Fi catalog…" briefly. Since `/api/search-products` isn't served by plain `vite dev` (it's a Vercel function), the fetch will 404 and the error state ("Couldn't load the product catalog…") should display instead of a crash. This confirms the loading/error UI works; full happy-path verification happens in Task 17 via `vercel dev`.

- [ ] **Step 6: Commit**

```bash
git add src/App.jsx
git commit -m "Fetch live product catalog in App.jsx with loading/error states"
```

---

### Task 13: ProductDetail drops weight/battery/advisor-note, adds retailer link; ProductCard shows retailer

Per the spec's Frontend changes section: "Every product card/detail view displays the retailer name ('JB Hi-Fi') and links out to the real product URL, since there's now only one data source and users should be able to verify/purchase."

**Files:**
- Modify: `src/components/ProductDetail.jsx`
- Modify: `src/components/ProductCard.jsx`

- [ ] **Step 1: Remove the Weight and Battery rows in ProductDetail**

Replace:

```js
const rows = [
  ["Category", "cat"],
  ["Processor", "proc"],
  ["RAM", "ram"],
  ["Storage", "stor"],
  ["Display", "disp"],
  ["Weight", "wt"],
  ["Battery", "bat"],
];
```

with:

```js
const rows = [
  ["Category", "cat"],
  ["Processor", "proc"],
  ["RAM", "ram"],
  ["Storage", "stor"],
  ["Display", "disp"],
];
```

- [ ] **Step 2: Replace the Advisor note block with a retailer link**

Replace:

```js
      <div className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-[11px] text-blue-700">
        <strong className="mb-1 block text-[10px] uppercase tracking-widest">Advisor note</strong>
        {product.why}
      </div>

      {selectedBundle && (
```

with:

```js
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
```

- [ ] **Step 3: Fix the same dead field reference in ProductDetail's header**

In `src/components/ProductDetail.jsx`, replace:

```js
      <p className="mb-3 text-xs text-slate-500">{product.tag}</p>
```

with:

```js
      <p className="mb-3 text-xs text-slate-500">{product.retailer}</p>
```

(`product.tag` was never populated in the original hardcoded data either — same dead field as ProductCard's, fixed for consistency.)

- [ ] **Step 4: Show the retailer name on ProductCard**

In `src/components/ProductCard.jsx`, replace:

```js
        <p className="mb-2 text-[10px] text-slate-500">{product.tag}</p>
```

with:

```js
        <p className="mb-2 text-[10px] text-slate-500">{product.retailer}</p>
```

(`product.tag` was never a populated field even in the original hardcoded data — this replaces a dead field reference with the live `retailer` value.)

- [ ] **Step 5: Commit**

```bash
git add src/components/ProductDetail.jsx src/components/ProductCard.jsx
git commit -m "Show retailer name and link on ProductCard/ProductDetail, drop weight/battery/advisor-note"
```

---

### Task 14: ComparePanel drops weight/battery rows

**Files:**
- Modify: `src/components/ComparePanel.jsx`

- [ ] **Step 1: Remove the Weight and Battery comparison rows**

Replace:

```js
function getCompareRows(a, b) {
  return [
    { label: "Price", a: money(a.price), b: money(b.price), winner: a.price <= b.price ? "A" : "B" },
    { label: "Processor", a: a.proc, b: b.proc },
    { label: "RAM", a: a.ram, b: b.ram, winner: parseInt(a.ram) >= parseInt(b.ram) ? "A" : "B" },
    { label: "Storage", a: a.stor, b: b.stor, winner: parseInt(a.stor) >= parseInt(b.stor) ? "A" : "B" },
    { label: "Display", a: a.disp, b: b.disp },
    { label: "Weight", a: a.wt, b: b.wt, winner: parseFloat(a.wt) <= parseFloat(b.wt) ? "A" : "B" },
    { label: "Battery", a: a.bat, b: b.bat, winner: parseInt(a.bat) >= parseInt(b.bat) ? "A" : "B" },
    { label: "Category", a: a.cat, b: b.cat },
    { label: "Brand", a: a.brand, b: b.brand },
  ];
}
```

with:

```js
function getCompareRows(a, b) {
  return [
    { label: "Price", a: money(a.price), b: money(b.price), winner: a.price <= b.price ? "A" : "B" },
    { label: "Processor", a: a.proc, b: b.proc },
    { label: "RAM", a: a.ram, b: b.ram, winner: parseInt(a.ram) >= parseInt(b.ram) ? "A" : "B" },
    { label: "Storage", a: a.stor, b: b.stor, winner: parseInt(a.stor) >= parseInt(b.stor) ? "A" : "B" },
    { label: "Display", a: a.disp, b: b.disp },
    { label: "Category", a: a.cat, b: b.cat },
    { label: "Brand", a: a.brand, b: b.brand },
  ];
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/ComparePanel.jsx
git commit -m "Drop weight/battery rows from ComparePanel"
```

---

### Task 15: AiAdvisor uses the live catalog via props

**Files:**
- Modify: `src/components/AiAdvisor.jsx`

**Interfaces:**
- Consumes: `products` prop supplied by Task 12 (`App.jsx`).

- [ ] **Step 1: Replace the static products import with a prop**

Replace:

```js
import React, { forwardRef, useImperativeHandle, useRef, useState, useEffect } from "react";
import { products } from "../data/products";
import { money } from "../utils/format";
```

with:

```js
import React, { forwardRef, useImperativeHandle, useRef, useState, useEffect } from "react";
import { money } from "../utils/format";
```

Replace:

```js
const AiAdvisor = forwardRef(function AiAdvisor({ onSelectProduct }, ref) {
```

with:

```js
const AiAdvisor = forwardRef(function AiAdvisor({ onSelectProduct, products }, ref) {
```

- [ ] **Step 2: Update copy that referred specifically to Surface devices**

Replace:

```js
              <span className="text-sm font-semibold text-white">AI Surface Advisor</span>
```

with:

```js
              <span className="text-sm font-semibold text-white">AI Laptop Advisor</span>
```

Replace:

```js
                <p className="font-medium text-slate-500">Ask me about Surface devices</p>
                <p className="mt-2 text-[10px]">Try:</p>
                <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                  {[
                    "Best laptop for a student under $2k",
                    "Portable 2-in-1 for business travel",
                    "Most powerful Surface available",
                  ].map((prompt) => (
```

with:

```js
                <p className="font-medium text-slate-500">Ask me about laptops</p>
                <p className="mt-2 text-[10px]">Try:</p>
                <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                  {[
                    "Best laptop for a student under $2k",
                    "Portable 2-in-1 for business travel",
                    "Best value laptop right now",
                  ].map((prompt) => (
```

Replace:

```js
              placeholder="Ask about Surface devices…"
```

with:

```js
              placeholder="Ask about laptops…"
```

- [ ] **Step 3: Commit**

```bash
git add src/components/AiAdvisor.jsx
git commit -m "AiAdvisor sources recommended products from the live catalog prop"
```

---

### Task 16: Remove the hardcoded Surface product data

**Files:**
- Delete: `src/data/products.js`

- [ ] **Step 1: Confirm nothing still imports it**

Run: `grep -rn "data/products" src/ api/ --include="*.js" --include="*.jsx"`
Expected: no output (all references were removed in Tasks 7, 12, 15)

- [ ] **Step 2: Delete the file**

Run: `git rm src/data/products.js`

- [ ] **Step 3: Commit**

```bash
git commit -m "Remove hardcoded Surface product data, replaced by the live catalog"
```

---

### Task 17: Provision Vercel KV and verify end-to-end

**Files:** none (infrastructure + manual verification)

- [ ] **Step 1: Provision a Vercel KV store**

In the Vercel dashboard for this project: Storage → Create Database → KV (Upstash Redis, free tier). Connect it to the project — this automatically adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the project's environment variables.

- [ ] **Step 2: Pull the env vars locally**

Run: `vercel env pull .env.local`
Expected: `.env.local` now contains `KV_REST_API_URL` and `KV_REST_API_TOKEN` alongside the existing `ANTHROPIC_API_KEY`. (`.env.local` is already gitignored — confirmed during design research.)

- [ ] **Step 3: Run the full local dev server (including API routes)**

Run: `vercel dev`
Expected: server starts, printing a local URL (typically `http://localhost:3000`).

- [ ] **Step 4: Verify the catalog endpoint returns real data**

Run: `curl http://localhost:3000/api/search-products`
Expected: JSON response with `"error": false` and a `products` array containing entries with `retailer: "JB Hi-Fi"`, real prices, and real JB Hi-Fi product URLs. Should be roughly 8 products on first run (see spec).

- [ ] **Step 5: Verify caching works**

Run: `curl http://localhost:3000/api/search-products` again immediately.
Expected: same result, returned near-instantly (cache hit — no new network calls to JB Hi-Fi). Confirm by checking Vercel dev's console output shows no `fetchCollection`-triggered network activity on the second call (no easy automated check for this — visual confirmation of response speed is sufficient).

- [ ] **Step 6: Verify the browsing UI end-to-end**

Open `http://localhost:3000` in a browser.
Expected:
- Product grid loads real JB Hi-Fi laptops (not "Loading…" or an error state).
- Sidebar's Brand and RAM filter chips reflect actual values from the live data (e.g. "MICROSOFT", "LENOVO", "HP" as brands).
- Clicking a product shows its detail view with no Weight/Battery rows and no "Advisor note" section.
- Selecting two products and going to the Compare tab shows a comparison with no Weight/Battery rows.

- [ ] **Step 7: Verify the AI advisor end-to-end**

In the running app, open the AI Advisor chat and send: "Best laptop for a student under $1000"
Expected: a response recommending real products from the live catalog, each rendered as a mini product card with a real JB Hi-Fi image and price. Clicking a card navigates to that product's detail view.

- [ ] **Step 8: Run the full test suite one more time**

Run: `npm test`
Expected: all unit tests still passing.

- [ ] **Step 9: No commit for this task** — it's infrastructure provisioning and manual verification, not a code change.
