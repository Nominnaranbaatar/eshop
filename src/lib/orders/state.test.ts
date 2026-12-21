import { describe, expect, it } from "vitest";
import { adminNextStatuses, canTransition, ORDER_STATUSES, refundableStatus, statusAfterRefund, type Actor, type OrderStatus } from "./state";

const ALLOWED: Record<Actor, [OrderStatus, OrderStatus][]> = {
  system: [
    ["pending", "paid"],
    ["pending", "cancelled"],
    ["cancelled", "paid"],
    ["cancelled", "refunded"],
    ["paid", "refunded"],
    ["processing", "refunded"],
    ["shipped", "refunded"],
    ["delivered", "partially_refunded"],
    ["delivered", "refunded"],
    ["partially_refunded", "refunded"],
  ],
  admin: [
    ["pending", "cancelled"],
    ["paid", "processing"],
    ["processing", "shipped"],
    ["shipped", "delivered"],
  ],
  customer: [["pending", "cancelled"]],
};

describe("order state machine", () => {
  for (const actor of ["system", "admin", "customer"] as Actor[]) {
    it(`${actor}: exactly the listed transitions are allowed, every other pair is rejected`, () => {
      const allowed = new Set(ALLOWED[actor].map(([a, b]) => `${a}>${b}`));
      for (const from of ORDER_STATUSES)
        for (const to of ORDER_STATUSES) {
          expect(canTransition(from, to, actor), `${actor} ${from} → ${to}`).toBe(allowed.has(`${from}>${to}`));
        }
    });
  }

  it("admin can never set paid", () => {
    for (const from of ORDER_STATUSES) expect(canTransition(from, "paid", "admin")).toBe(false);
  });

  it("terminal states have no admin exits", () => {
    for (const s of ["cancelled", "refunded", "delivered", "partially_refunded", "pending"] as const)
      expect(adminNextStatuses(s).every((n) => n === "cancelled" && s === "pending")).toBe(true);
  });

  it("customer cannot cancel once paid", () => {
    expect(canTransition("paid", "cancelled", "customer")).toBe(false);
    expect(canTransition("shipped", "cancelled", "customer")).toBe(false);
  });

  it("refundable states", () => {
    expect(refundableStatus("pending", "open")).toBe(false);
    expect(refundableStatus("cancelled", "expired")).toBe(false);
    expect(refundableStatus("cancelled", "paid_needs_refund")).toBe(true);
    expect(refundableStatus("refunded", "paid")).toBe(false);
    expect(refundableStatus("delivered", "paid")).toBe(true);
  });

  it("status after refund", () => {
    expect(statusAfterRefund("shipped", 1000, 5000)).toBe("shipped"); // fulfillment stage kept
    expect(statusAfterRefund("delivered", 1000, 5000)).toBe("partially_refunded");
    expect(statusAfterRefund("partially_refunded", 2000, 5000)).toBe("partially_refunded");
    expect(statusAfterRefund("shipped", 5000, 5000)).toBe("refunded");
    expect(statusAfterRefund("cancelled", 1000, 5000)).toBe("cancelled");
    expect(statusAfterRefund("cancelled", 5000, 5000)).toBe("refunded");
  });
});
