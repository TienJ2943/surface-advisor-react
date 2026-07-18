import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchAllLaptops } from "./jbhifi.js";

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
    expect(body.attributesToRetrieve).toContain("facets");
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
