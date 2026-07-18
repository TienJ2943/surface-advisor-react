import { describe, it, expect } from "vitest";
import { deriveFilterOptions } from "./deriveFilterOptions.js";

describe("deriveFilterOptions", () => {
  it("returns unique sorted brands and rams from the product list", () => {
    const products = [
      { brand: "LENOVO", ram: "16GB" },
      { brand: "HP", ram: "8GB" },
      { brand: "LENOVO", ram: "16GB" },
      { brand: "MICROSOFT", ram: undefined },
    ];

    const result = deriveFilterOptions(products);

    expect(result.brands).toEqual(["HP", "LENOVO", "MICROSOFT"]);
    expect(result.rams).toEqual(["8GB", "16GB"]);
  });

  it("returns empty arrays for an empty product list", () => {
    expect(deriveFilterOptions([])).toEqual({ brands: [], rams: [] });
  });
});
