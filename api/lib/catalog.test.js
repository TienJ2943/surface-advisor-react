import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./jbhifi.js", () => ({ fetchCollection: vi.fn() }));
vi.mock("./cache.js", () => ({ getCached: vi.fn(), setCached: vi.fn() }));

import { fetchCollection } from "./jbhifi.js";
import { getCached, setCached } from "./cache.js";
import { getCatalog, __clearCatalogMemoForTests } from "./catalog.js";

const LAPTOP_A = {
  title: "Test Laptop A 14-inch Intel N100 256GB",
  handle: "test-laptop-a",
  vendor: "TESTBRAND",
  tags: ["InStock"],
  variants: [{ price: "999.00" }],
  images: [{ src: "https://example.com/a.jpg" }],
};

const NON_LAPTOP = {
  title: "Random Toy Car",
  handle: "toy-car",
  vendor: "TOYCO",
  tags: ["InStock"],
  variants: [{ price: "20.00" }],
  images: [{ src: "https://example.com/toy.jpg" }],
};

describe("getCatalog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __clearCatalogMemoForTests();
  });

  it("returns the cached catalog on a cache hit without fetching", async () => {
    getCached.mockResolvedValue([{ id: "cached-product" }]);

    const result = await getCatalog();

    expect(result).toEqual([{ id: "cached-product" }]);
    expect(fetchCollection).not.toHaveBeenCalled();
  });

  it("fetches all collections, normalizes, dedupes, and caches on a cache miss", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection.mockResolvedValue([LAPTOP_A, NON_LAPTOP]);

    const result = await getCatalog();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("test-laptop-a");
    expect(setCached).toHaveBeenCalledWith(
      "jbhifi:catalog",
      expect.any(Array),
      expect.any(Number)
    );
  });

  it("de-duplicates products that appear in more than one collection", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection.mockResolvedValue([LAPTOP_A]);

    const result = await getCatalog();

    const ids = result.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("returns results from collections that succeed even if others fail", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection
      .mockResolvedValueOnce([LAPTOP_A])
      .mockRejectedValue(new Error("network error"));

    const result = await getCatalog();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("test-laptop-a");
  });

  it("does not cache an empty result", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection.mockRejectedValue(new Error("network error"));

    const result = await getCatalog();

    expect(result).toEqual([]);
    expect(setCached).not.toHaveBeenCalled();
  });

  it("serves subsequent calls from the in-process memo when KV is cold", async () => {
    getCached.mockResolvedValue(null);
    fetchCollection.mockResolvedValue([LAPTOP_A, NON_LAPTOP]);

    const first = await getCatalog();
    expect(fetchCollection).toHaveBeenCalled();

    fetchCollection.mockClear();
    const second = await getCatalog();

    expect(second).toEqual(first);
    expect(fetchCollection).not.toHaveBeenCalled();
  });
});
