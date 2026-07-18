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
