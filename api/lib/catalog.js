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
  "cheap-laptops_1784av4a5cowlorqwenhud",
];

// Second-tier, in-process memo. Covers the common case where no Vercel KV
// store is provisioned (getCached always returns null), so we don't re-fetch
// all ~15 collections on every request within the same server instance.
let memo = null; // { products, expiresAt }

export async function getCatalog() {
  const cached = await getCached(CACHE_KEY);
  if (cached) return cached;

  if (memo && memo.expiresAt > Date.now()) {
    return memo.products;
  }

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
    memo = { products, expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000 };
  }

  return products;
}

// Test-only hook: clears the in-process memo so tests don't leak state
// across cases within the same module instance.
export function __clearCatalogMemoForTests() {
  memo = null;
}
