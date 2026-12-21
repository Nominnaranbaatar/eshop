import { describe, expect, it } from "vitest";
import { formatMnt, formatOrderNumber } from "./format";

describe("format", () => {
  it("formats MNT as integer with grouping", () => {
    expect(formatMnt(129000)).toBe("129,000₮");
    expect(formatMnt(100_000_000)).toBe("100,000,000₮");
  });
  it("formats order numbers", () => {
    expect(formatOrderNumber(1001)).toBe("ORD-1001");
  });
});
