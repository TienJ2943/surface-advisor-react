const BASE_URL = "https://www.jbhifi.com.au";

// JB Hi-Fi's public client-side Algolia search credentials, extracted from
// the theme bundles jbhifi.com.au serves to every browser. Search-only key —
// the same index that powers the site's own category pages.
const ALGOLIA_APP_ID = "VTVKM5URPX";
const ALGOLIA_SEARCH_KEY = "a0c0108d737ad5ab54a0e2da900bf040";
const ALGOLIA_INDEX = "shopify_products_families";
const ALGOLIA_URL = `https://${ALGOLIA_APP_ID}-dsn.algolia.net/1/indexes/${ALGOLIA_INDEX}/query`;

// Matches the site's own laptop category pages: every laptop currently
// displayed on jbhifi.com.au, including brands absent from the deal
// collections (Apple, Gigabyte, Alienware, ...).
const LAPTOP_FILTERS = 'category_hierarchy:"Laptops" AND availability.displayProduct:true';

const HIT_ATTRIBUTES = ["title", "handle", "vendor", "price", "product_image", "availability"];

export async function fetchAllLaptops() {
  const hits = [];
  let page = 0;
  let nbPages = 1;

  while (page < nbPages) {
    const res = await fetch(ALGOLIA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-algolia-application-id": ALGOLIA_APP_ID,
        "x-algolia-api-key": ALGOLIA_SEARCH_KEY,
      },
      body: JSON.stringify({
        query: "",
        filters: LAPTOP_FILTERS,
        hitsPerPage: 1000,
        page,
        attributesToRetrieve: HIT_ATTRIBUTES,
        attributesToHighlight: [],
      }),
    });

    if (!res.ok) {
      throw new Error(`JB Hi-Fi laptop search failed: HTTP ${res.status}`);
    }

    const data = await res.json();
    hits.push(...(data.hits ?? []));
    nbPages = data.nbPages ?? 1;
    page += 1;
  }

  return hits;
}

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
