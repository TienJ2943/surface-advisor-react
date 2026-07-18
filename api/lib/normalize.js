const TWO_IN_ONE_RE = /2-in-1|detachable|surface pro/i;

const DISPLAY_RE = /(\d{1,2}(?:\.\d)?)-?(?:inch|")/i;
const CAPACITY_COMBO_RE = /(\d{1,4})\s?(GB|TB)\/(\d{1,4})\s?(GB|TB)/i;
const BRACKETED_CAPACITY_RE = /[[(](\d{1,4}\s?(?:GB|TB))[\])]/i;
const PROCESSOR_RE =
  /(Snapdragon\s+X\d?\s*(?:Plus|Elite)?|Intel\s+(?:Core\s+)?(?:Ultra\s+)?[\w-]+|MTK\d+|(?:AMD\s+)?Ryzen\s+(?:AI\s+)?\d+\s*\w*|M\d+(?:\s(?:Pro|Max|Ultra))?\s+Chip)/i;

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

  const comboMatch = title.match(CAPACITY_COMBO_RE);
  if (comboMatch) {
    // Titles list RAM/storage in either order ("512GB/16GB", "16GB/512GB",
    // "1TB/24GB") — the larger capacity is always the storage.
    const first = { n: Number(comboMatch[1]), unit: comboMatch[2].toUpperCase() };
    const second = { n: Number(comboMatch[3]), unit: comboMatch[4].toUpperCase() };
    const gb = (c) => c.n * (c.unit === "TB" ? 1024 : 1);
    const [ram, stor] = gb(first) <= gb(second) ? [first, second] : [second, first];
    specs.stor = `${stor.n}${stor.unit}`;
    specs.ram = `${ram.n}${ram.unit}`;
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

// Statuses JB Hi-Fi's own site renders as purchasable right now.
const IN_STOCK_STATUSES = new Set(["InStock", "LimitedStock"]);

// JB Hi-Fi vendors include sub-brand variants ("LENOVO - YOGA", "HP VICTUS",
// "DELL XPS") that would fragment the brand filter; the first word is the
// parent brand for every vendor in the live catalog.
function parentBrand(vendor) {
  if (!vendor) return "Unknown";
  return vendor.split(/[\s-]+/)[0];
}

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

// Normalizes a record from JB Hi-Fi's Algolia index (shopify_products_families).
// Records are pre-filtered to the Laptops category by the search query, so no
// title-keyword gate is needed (MacBook titles never say "laptop").
export function normalizeHit(hit) {
  if (!hit?.handle || !hit?.title) return null;

  const price = Number(hit.price ?? 0);
  const parsedSpecs = parseSpecsFromTitle(hit.title);

  return {
    id: hit.handle,
    name: hit.title,
    price,
    imageUrl: hit.product_image ?? null,
    url: `https://www.jbhifi.com.au/products/${hit.handle}`,
    retailer: "JB Hi-Fi",
    brand: parentBrand(hit.vendor),
    cat: classifyCategory(hit.title),
    uses: inferUses(price),
    inStock: IN_STOCK_STATUSES.has(hit.availability?.overallStatus),
    specifications: extractSpecifications(hit.facets),
    ...parsedSpecs,
    specs: buildSpecChips(parsedSpecs),
  };
}
