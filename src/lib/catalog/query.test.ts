import { describe, expect, it } from "vitest";
import { catalogHref, EMPTY_QUERY, parseCatalogQuery, toPrefixTsquery } from "./query";

describe("parseCatalogQuery", () => {
  it("returns defaults for an empty URL", () => {
    expect(parseCatalogQuery({})).toEqual(EMPTY_QUERY);
  });

  it("parses every filter", () => {
    expect(
      parseCatalogQuery({
        q: "  ноос   цамц ",
        category: "knitwear",
        sort: "price-asc",
        minPrice: "100000",
        maxPrice: "300000",
        inStock: "1",
        page: "2",
      }),
    ).toEqual({
      q: "ноос цамц",
      category: "knitwear",
      sort: "price-asc",
      minPrice: 100000,
      maxPrice: 300000,
      inStock: true,
      page: 2,
    });
  });

  it("defaults to relevance when searching, and never uses relevance without a query", () => {
    expect(parseCatalogQuery({ q: "ваар" }).sort).toBe("relevance");
    expect(parseCatalogQuery({ sort: "relevance" }).sort).toBe("featured");
  });

  it("rejects malformed values instead of throwing", () => {
    const q = parseCatalogQuery({
      category: "../etc",
      sort: "drop table",
      minPrice: "-5",
      maxPrice: "1e9",
      page: "0",
      inStock: "true",
    });
    expect(q).toEqual(EMPTY_QUERY);
  });

  it("swaps an inverted price range and caps long queries", () => {
    const q = parseCatalogQuery({ minPrice: "500000", maxPrice: "100000", q: "а".repeat(500) });
    expect([q.minPrice, q.maxPrice]).toEqual([100000, 500000]);
    expect(q.q).toHaveLength(100);
  });

  it("takes the first value of repeated params", () => {
    expect(parseCatalogQuery({ category: ["lighting", "living"] }).category).toBe("lighting");
  });
});

describe("catalogHref", () => {
  it("omits defaults", () => {
    expect(catalogHref(EMPTY_QUERY)).toBe("/products");
  });

  it("round-trips through the parser", () => {
    const href = catalogHref(EMPTY_QUERY, { q: "чийдэн", category: "lighting", maxPrice: 600000, sort: "price-desc" });
    const sp = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(parseCatalogQuery(sp)).toMatchObject({ q: "чийдэн", category: "lighting", maxPrice: 600000, sort: "price-desc" });
  });

  it("resets the page on filter change but keeps an explicit page", () => {
    const onPage3 = { ...EMPTY_QUERY, page: 3 };
    expect(catalogHref(onPage3, { category: "living" })).toBe("/products?category=living");
    expect(catalogHref(onPage3, { page: 4 })).toBe("/products?page=4");
  });

  it("drops relevance sort when the query is cleared", () => {
    const searching = parseCatalogQuery({ q: "ваар" });
    expect(catalogHref(searching, { q: null })).toBe("/products");
  });
});

describe("toPrefixTsquery", () => {
  it("builds a prefix AND query from words", () => {
    expect(toPrefixTsquery("Ноос  Цамц")).toBe("ноос:* & цамц:*");
  });

  it("strips tsquery operators so user input can't break the query", () => {
    expect(toPrefixTsquery("a|b & !c:* (d)")).toBe("a:* & b:* & c:* & d:*");
    expect(toPrefixTsquery("!!! ''")).toBeNull();
    expect(toPrefixTsquery(null)).toBeNull();
  });
});
