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
