import { fetchAllLaptops } from "./jbhifi.js";
import { normalizeHit } from "./normalize.js";
import { getCached, setCached } from "./cache.js";

const CACHE_KEY = "jbhifi:catalog";
const CACHE_TTL_SECONDS = 8 * 60 * 60;

// Second-tier, in-process memo. Covers the common case where no Vercel KV
// store is provisioned (getCached always returns null), so we don't re-query
// the full catalog on every request within the same server instance.
let memo = null; // { products, expiresAt }

export async function getCatalog() {
  const cached = await getCached(CACHE_KEY);
  if (cached) return cached;

  if (memo && memo.expiresAt > Date.now()) {
    return memo.products;
  }

  const hits = await fetchAllLaptops();

  const seenHandles = new Set();
  const products = [];
  for (const hit of hits) {
    const product = normalizeHit(hit);
    if (!product || seenHandles.has(product.id)) continue;
    seenHandles.add(product.id);
    products.push(product);
  }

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
