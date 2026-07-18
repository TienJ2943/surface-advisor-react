export async function fetchProducts() {
  const res = await fetch("/api/search-products");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const data = await res.json();
  if (data.error) throw new Error("JB Hi-Fi catalog unavailable");

  return data.products;
}
