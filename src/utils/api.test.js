import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchProducts } from "./api.js";

describe("fetchProducts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the products array on success", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ products: [{ id: "a" }], error: false }),
    });

    const result = await fetchProducts();

    expect(result).toEqual([{ id: "a" }]);
    expect(global.fetch).toHaveBeenCalledWith("/api/search-products");
  });

  it("throws when the response is not ok", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });

    await expect(fetchProducts()).rejects.toThrow("HTTP 500");
  });

  it("throws when the API reports an error flag", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ products: [], error: true }),
    });

    await expect(fetchProducts()).rejects.toThrow("JB Hi-Fi catalog unavailable");
  });
});
