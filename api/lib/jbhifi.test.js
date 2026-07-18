import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchCollection } from "./jbhifi.js";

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
