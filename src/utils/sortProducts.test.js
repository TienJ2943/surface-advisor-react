import { describe, it, expect } from "vitest";
import { sortProducts } from "./sortProducts.js";

const PRODUCTS = [
  { id: "b", name: "Zephyrus G14", brand: "ASUS", price: 2499 },
  { id: "a", name: "MacBook Air", brand: "APPLE", price: 1699 },
  { id: "c", name: "IdeaPad Slim 3", brand: "LENOVO", price: 649 },
  { id: "d", name: "MacBook Pro", brand: "APPLE", price: 3499 },
];

describe("sortProducts", () => {
  it("returns the input order unchanged for 'featured'", () => {
    expect(sortProducts(PRODUCTS, "featured").map((p) => p.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("sorts by price ascending and descending", () => {
    expect(sortProducts(PRODUCTS, "price-asc").map((p) => p.id)).toEqual(["c", "a", "b", "d"]);
    expect(sortProducts(PRODUCTS, "price-desc").map((p) => p.id)).toEqual(["d", "b", "a", "c"]);
  });

  it("sorts by name A-Z", () => {
    expect(sortProducts(PRODUCTS, "name").map((p) => p.id)).toEqual(["c", "a", "d", "b"]);
  });

  it("sorts by brand A-Z with name as tiebreaker", () => {
    expect(sortProducts(PRODUCTS, "brand").map((p) => p.id)).toEqual(["a", "d", "b", "c"]);
  });

  it("falls back to featured order for an unknown key", () => {
    expect(sortProducts(PRODUCTS, "bogus").map((p) => p.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("does not mutate the input array", () => {
    const input = [...PRODUCTS];
    sortProducts(input, "price-asc");
    expect(input.map((p) => p.id)).toEqual(["b", "a", "c", "d"]);
  });
});
