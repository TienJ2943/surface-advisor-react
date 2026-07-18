export function deriveFilterOptions(products) {
  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))].sort();
  const rams = [...new Set(products.map((p) => p.ram).filter(Boolean))].sort(
    (a, b) => parseInt(a, 10) - parseInt(b, 10)
  );
  return { brands, rams };
}
