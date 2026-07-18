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
