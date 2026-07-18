import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./jbhifi.js", () => ({ fetchAllLaptops: vi.fn() }));
vi.mock("./cache.js", () => ({ getCached: vi.fn(), setCached: vi.fn() }));

import { fetchAllLaptops } from "./jbhifi.js";
import { getCached, setCached } from "./cache.js";
import { getCatalog, __clearCatalogMemoForTests } from "./catalog.js";

const HIT_A = {
  title: 'Test Laptop A 14" Laptop (Intel N100)[256GB]',
  handle: "test-laptop-a",
  vendor: "TESTBRAND",
  price: 999,
  product_image: "https://example.com/a.jpg",
  availability: { overallStatus: "InStock" },
};

const HIT_B = {
  title: "Apple MacBook Air 13-inch with M4 Chip, 256GB/16GB (Midnight)",
  handle: "test-macbook-air",
  vendor: "APPLE",
  price: 1699,
  product_image: "https://example.com/b.jpg",
  availability: { overallStatus: "InStock" },
};

const INVALID_HIT = { title: "Record with no handle", price: 10 };

describe("getCatalog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __clearCatalogMemoForTests();
  });

  it("returns the cached catalog on a cache hit without fetching", async () => {
    getCached.mockResolvedValue([{ id: "cached-product" }]);

    const result = await getCatalog();

    expect(result).toEqual([{ id: "cached-product" }]);
    expect(fetchAllLaptops).not.toHaveBeenCalled();
  });

  it("fetches, normalizes, dedupes, and caches on a cache miss", async () => {
    getCached.mockResolvedValue(null);
    fetchAllLaptops.mockResolvedValue([HIT_A, HIT_B, HIT_A, INVALID_HIT]);

    const result = await getCatalog();

    const ids = result.map((p) => p.id);
    expect(ids).toEqual(["test-laptop-a", "test-macbook-air"]);
    expect(setCached).toHaveBeenCalledWith(
      "jbhifi:catalog",
      expect.any(Array),
      expect.any(Number)
    );
  });

  it("propagates a fetch failure so the endpoint can signal an error", async () => {
    getCached.mockResolvedValue(null);
    fetchAllLaptops.mockRejectedValue(new Error("network error"));

    await expect(getCatalog()).rejects.toThrow("network error");
    expect(setCached).not.toHaveBeenCalled();
  });

  it("does not cache an empty result", async () => {
    getCached.mockResolvedValue(null);
    fetchAllLaptops.mockResolvedValue([]);

    const result = await getCatalog();

    expect(result).toEqual([]);
    expect(setCached).not.toHaveBeenCalled();
  });

  it("serves subsequent calls from the in-process memo when KV is cold", async () => {
    getCached.mockResolvedValue(null);
    fetchAllLaptops.mockResolvedValue([HIT_A, HIT_B]);

    const first = await getCatalog();
    expect(fetchAllLaptops).toHaveBeenCalled();

    fetchAllLaptops.mockClear();
    const second = await getCatalog();

    expect(second).toEqual(first);
    expect(fetchAllLaptops).not.toHaveBeenCalled();
  });
});
