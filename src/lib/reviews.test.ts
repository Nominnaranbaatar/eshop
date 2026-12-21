import { describe, expect, it } from "vitest";
import { displayName, reviewSchema } from "./reviews";

describe("displayName", () => {
  it("first name + last initial", () => {
    expect(displayName("Hannah Wilson")).toBe("Hannah W.");
    expect(displayName("  Бат-Эрдэнэ   болд ")).toBe("Бат-Эрдэнэ Б.");
    expect(displayName("Anna Maria Lopez")).toBe("Anna L.");
  });
  it("single word or empty", () => {
    expect(displayName("Сарнай")).toBe("Сарнай");
    expect(displayName("   ")).toBe("Үйлчлүүлэгч");
  });
});

describe("reviewSchema", () => {
  const ok = { productId: 1, rating: 5, title: "", body: "Маш сайхан чанартай бараа." };
  it("accepts a valid review", () => expect(reviewSchema.safeParse(ok).success).toBe(true));
  it("rejects bad ratings and short bodies", () => {
    expect(reviewSchema.safeParse({ ...ok, rating: 0 }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...ok, rating: 6 }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...ok, rating: 4.5 }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...ok, body: "богино" }).success).toBe(false);
  });
});
