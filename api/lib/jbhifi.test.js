import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchCollection, fetchAllLaptops } from "./jbhifi.js";

describe("fetchCollection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the products array from a successful response", async () => {
    const mockProducts = [{ title: "Test Laptop", handle: "test-laptop" }];
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ products: mockProducts }),
    });

    const result = await fetchCollection("hot-deals-on-laptops");

    expect(result).toEqual(mockProducts);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://www.jbhifi.com.au/collections/hot-deals-on-laptops/products.json?limit=250",
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it("returns an empty array when the response has no products field", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });

    const result = await fetchCollection("empty-collection");

    expect(result).toEqual([]);
  });

  it("throws when the HTTP response is not ok", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 });

    await expect(fetchCollection("missing-collection")).rejects.toThrow(
      'JB Hi-Fi collection fetch failed for "missing-collection": HTTP 404'
    );
  });
});

describe("fetchAllLaptops", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("queries the Algolia laptops category filtered to displayed products", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ hits: [{ handle: "laptop-a" }], nbPages: 1 }),
    });

    const result = await fetchAllLaptops();

    expect(result).toEqual([{ handle: "laptop-a" }]);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain("algolia.net/1/indexes/shopify_products_families/query");
    expect(options.method).toBe("POST");
    const body = JSON.parse(options.body);
    expect(body.filters).toBe(
      'category_hierarchy:"Laptops" AND availability.displayProduct:true'
    );
    expect(body.page).toBe(0);
  });

  it("concatenates hits across multiple pages", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ hits: [{ handle: "page0" }], nbPages: 2 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ hits: [{ handle: "page1" }], nbPages: 2 }),
      });

    const result = await fetchAllLaptops();

    expect(result).toEqual([{ handle: "page0" }, { handle: "page1" }]);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(global.fetch.mock.calls[1][1].body).page).toBe(1);
  });

  it("throws when the Algolia response is not ok", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 403 });

    await expect(fetchAllLaptops()).rejects.toThrow(
      "JB Hi-Fi laptop search failed: HTTP 403"
    );
  });
});
