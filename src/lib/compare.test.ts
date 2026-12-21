import { describe, expect, it } from "vitest";
import { COMPARE_MAX, parseCompareCookie, serializeCompare, toggleCompare } from "./compare";

describe("compare cookie", () => {
  it("round-trips", () => {
    expect(parseCompareCookie(serializeCompare([3, 1, 7]))).toEqual([3, 1, 7]);
  });

  it("ignores junk, duplicates and overflow", () => {
    expect(parseCompareCookie("1.x.1.-2.0.5.6.7.8")).toEqual([1, 5, 6, 7]);
    expect(parseCompareCookie(undefined)).toEqual([]);
    expect(parseCompareCookie("9".repeat(100))).toEqual([]);
  });

  it("toggles and refuses beyond the limit", () => {
    expect(toggleCompare([1], 2)).toEqual({ ids: [1, 2], result: "added" });
    expect(toggleCompare([1, 2], 1)).toEqual({ ids: [2], result: "removed" });
    const full = Array.from({ length: COMPARE_MAX }, (_, i) => i + 1);
    expect(toggleCompare(full, 99)).toEqual({ ids: full, result: "full" });
  });
});
