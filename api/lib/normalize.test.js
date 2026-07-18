import { describe, it, expect } from "vitest";
import {
  classifyCategory,
  inferUses,
  parseSpecsFromTitle,
  normalizeHit,
  extractSpecifications,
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
};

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

// Records from JB Hi-Fi's Algolia search index (shopify_products_families),
// captured live 2026-07-19. This is the same source the jbhifi.com.au
// category pages query, so it covers brands the collection feeds never
// exposed (Apple, Gigabyte, Aftershock, ...).
const HITS = {
  dell: {
    title: 'Dell 15 DC15255 15.6" FHD 120Hz Laptop (Ryzen 3)[512GB]',
    handle: "dell-15-dc15255-15-6-fhd-120hz-laptop-ryzen-3512gb",
    vendor: "DELL",
    price: 849,
    product_image:
      "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/829793-Product-0-I-638912465402323891.jpg?v=1755649811",
    availability: { overallStatus: "InStock" },
  },
  macbookPro: {
    title: "Apple MacBook Pro 14-inch with M5 Chip, 1TB/24GB (Space Black)",
    handle: "apple-macbook-pro-14-inch-with-m5-chip-1tb-24gb-space-black",
    vendor: "APPLE",
    price: 3499,
    product_image: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/mbp14.jpg",
    availability: { overallStatus: "AwaitingStock" },
  },
  surface7thEd: {
    title:
      'Microsoft Surface Laptop (7th Edition) Copilot+ AI PC 13.8" Snapdragon X Plus 10 core/16GB/512GB (Sapphire)',
    handle: "microsoft-surface-laptop-7th-edition-13-8-snapdragon-x-plus-16gb-512gb-sapphire",
    vendor: "MICROSOFT",
    price: 1699,
    product_image: "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/surface7.jpg",
    availability: { overallStatus: "LimitedStock" },
  },
};

describe("parseSpecsFromTitle (Algolia catalog title formats)", () => {
  it("parses an Apple MacBook title with an M-series chip and TB/GB combo", () => {
    expect(parseSpecsFromTitle(HITS.macbookPro.title)).toEqual({
      disp: '14"',
      stor: "1TB",
      ram: "24GB",
      proc: "M5 Chip",
    });
  });

  it("treats the larger value of a GB/GB combo as storage regardless of order", () => {
    expect(parseSpecsFromTitle(HITS.surface7thEd.title)).toEqual(
      expect.objectContaining({ stor: "512GB", ram: "16GB" })
    );
  });
});

describe("normalizeHit", () => {
  it("maps an Algolia hit to the Product shape", () => {
    expect(normalizeHit(HITS.dell)).toEqual({
      id: "dell-15-dc15255-15-6-fhd-120hz-laptop-ryzen-3512gb",
      name: 'Dell 15 DC15255 15.6" FHD 120Hz Laptop (Ryzen 3)[512GB]',
      price: 849,
      imageUrl:
        "https://cdn.shopify.com/s/files/1/0024/9803/5810/files/829793-Product-0-I-638912465402323891.jpg?v=1755649811",
      url: "https://www.jbhifi.com.au/products/dell-15-dc15255-15-6-fhd-120hz-laptop-ryzen-3512gb",
      retailer: "JB Hi-Fi",
      brand: "DELL",
      cat: "Laptop",
      uses: ["personal", "school"],
      inStock: true,
      specifications: {},
      disp: '15.6"',
      stor: "512GB",
      proc: "Ryzen 3",
      specs: ['15.6" display', "Ryzen 3", "512GB"],
    });
  });

  it("normalizes a MacBook even though its title has no 'laptop' keyword", () => {
    const product = normalizeHit(HITS.macbookPro);
    expect(product).not.toBeNull();
    expect(product.brand).toBe("APPLE");
    expect(product.cat).toBe("Laptop");
  });

  it("treats LimitedStock as in stock and AwaitingStock as out of stock", () => {
    expect(normalizeHit(HITS.surface7thEd).inStock).toBe(true);
    expect(normalizeHit(HITS.macbookPro).inStock).toBe(false);
  });

  it("returns null for a record missing a handle or title", () => {
    expect(normalizeHit({ title: "No handle" })).toBeNull();
    expect(normalizeHit({ handle: "no-title" })).toBeNull();
  });

  it("collapses sub-brand vendors into their parent brand", () => {
    const withVendor = (vendor) => normalizeHit({ ...HITS.dell, vendor }).brand;
    expect(withVendor("LENOVO - YOGA")).toBe("LENOVO");
    expect(withVendor("HP VICTUS")).toBe("HP");
    expect(withVendor("HP OMEN")).toBe("HP");
    expect(withVendor("DELL XPS")).toBe("DELL");
    expect(withVendor("AFTERSHOCK PC")).toBe("AFTERSHOCK");
    expect(withVendor("MICROSOFT")).toBe("MICROSOFT");
  });
});

// Facet sheets captured live from the Algolia index on 2026-07-19.
const FACETS = {
  legion: {
    "Processor Type": ["Intel Core Ultra 9"],
    "Processor Model Number": ["275HX"],
    "Graphics card series": ["NVIDIA GeForce RTX 5070 Ti"],
    "Graphics processor": [],
    "Graphics memory": ["12GB"],
    "RAM (GB)": [32],
    "Total Storage": ["1TB"],
    "Display size (inches)": [16],
    "Screen Resolution": ["WQXGA"],
    "Refresh Rate (Hz)": [240],
    "Operating system": ["Windows 11 Home"],
    "Product Weight (kg)": [2.42],
    "Battery WHr": [80],
  },
  macbook: {
    "Processor Type": ["Apple M5"],
    "Processor Model Number": [],
    "Graphics card series": [],
    "Graphics processor": ["10 Core GPU"],
    "Graphics memory": [],
    "RAM (GB)": [24],
    "Total Storage": ["1TB"],
    "Display size (inches)": [14.2],
    "Screen Resolution": ["Liquid Retina XDR display"],
    "Refresh Rate (Hz)": [120],
    "Operating system": ["MacOS Sonoma"],
    "Product Weight (kg)": [],
    "Battery WHr": [72.4],
  },
  aftershock: {
    "Processor Type": ["AMD Ryzen 9"],
    "RAM (GB)": ["32"],
    "Operating system": ["Windows 11 Home"],
    "Product Weight (kg)": ["6"],
  },
};

describe("extractSpecifications", () => {
  it("maps a full facet sheet to all 8 keys", () => {
    expect(extractSpecifications(FACETS.legion)).toEqual({
      cpu: "Intel Core Ultra 9 275HX",
      gpu: "NVIDIA GeForce RTX 5070 Ti 12GB",
      ram: "32GB",
      storage: "1TB",
      display: '16" WQXGA 240Hz',
      os: "Windows 11 Home",
      weight: "2.42 kg",
      battery: "80 WHr",
    });
  });

  it("falls back to Graphics processor and omits keys with empty arrays", () => {
    expect(extractSpecifications(FACETS.macbook)).toEqual({
      cpu: "Apple M5",
      gpu: "10 Core GPU",
      ram: "24GB",
      storage: "1TB",
      display: '14.2" Liquid Retina XDR display 120Hz',
      os: "MacOS Sonoma",
      battery: "72.4 WHr",
    });
  });

  it("handles string-typed numbers and sparse sheets", () => {
    expect(extractSpecifications(FACETS.aftershock)).toEqual({
      cpu: "AMD Ryzen 9",
      ram: "32GB",
      os: "Windows 11 Home",
      weight: "6 kg",
    });
  });

  it("returns an empty object for missing facets", () => {
    expect(extractSpecifications(undefined)).toEqual({});
    expect(extractSpecifications({})).toEqual({});
  });
});

describe("normalizeHit specifications", () => {
  it("attaches extracted specifications to the product", () => {
    const product = normalizeHit({ ...HITS.dell, facets: FACETS.legion });
    expect(product.specifications.cpu).toBe("Intel Core Ultra 9 275HX");
  });

  it("attaches an empty object when the hit has no facets", () => {
    expect(normalizeHit(HITS.dell).specifications).toEqual({});
  });
});
