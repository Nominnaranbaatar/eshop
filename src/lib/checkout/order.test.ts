import { describe, expect, it } from "vitest";
import { allowedMethods, cartHashSource, checkoutSchema, normalizePhone, orderTotals, vatOf, type CheckoutInput } from "./order";

const base: CheckoutInput = {
  fullName: "Бат Болд",
  phone: "9911 2233",
  province: "Улаанбаатар",
  district: "Баянгол",
  khoroo: "3-р хороо",
  line: "12-р байр, 45 тоот",
  shippingMethod: "ub_standard",
  ebarimtRecipient: "citizen",
};

describe("totals", () => {
  it("standard UB shipping is free from 300,000₮", () => {
    expect(orderTotals(299_999, "ub_standard")).toMatchObject({ shipping: 7_000, total: 306_999 });
    expect(orderTotals(300_000, "ub_standard")).toMatchObject({ shipping: 0, total: 300_000 });
  });

  it("express and countryside are never free", () => {
    expect(orderTotals(900_000, "ub_express").shipping).toBe(15_000);
    expect(orderTotals(900_000, "countryside").shipping).toBe(20_000);
  });

  it("extracts VAT from inclusive prices", () => {
    expect(vatOf(110_000)).toBe(10_000);
    expect(vatOf(89_000)).toBe(8_091);
  });

  it("restricts methods by province", () => {
    expect(allowedMethods("Улаанбаатар")).toEqual(["ub_standard", "ub_express"]);
    expect(allowedMethods("Дархан-Уул")).toEqual(["countryside"]);
  });
});

describe("phone", () => {
  it("accepts +976 and separators", () => {
    expect(normalizePhone("+976 9911-2233")).toBe("99112233");
    expect(normalizePhone("99112233")).toBe("99112233");
  });
  it("rejects wrong lengths", () => {
    expect(normalizePhone("9911223")).toBeNull();
    expect(normalizePhone("991122334")).toBeNull();
    expect(normalizePhone("09112233")).toBeNull();
  });
});

describe("checkoutSchema", () => {
  it("parses a valid UB address", () => {
    const r = checkoutSchema.parse(base);
    expect(r.phone).toBe("99112233");
    expect(r.ebarimtConsumerNo).toBeNull();
  });

  it("rejects countryside shipping inside UB and UB shipping outside", () => {
    expect(checkoutSchema.safeParse({ ...base, shippingMethod: "countryside" }).success).toBe(false);
    expect(
      checkoutSchema.safeParse({ ...base, province: "Орхон", district: "Баян-Өндөр", shippingMethod: "ub_express" }).success,
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({ ...base, province: "Орхон", district: "Баян-Өндөр", shippingMethod: "countryside" }).success,
    ).toBe(true);
  });

  it("validates eBarimt numbers and drops the unused one", () => {
    expect(checkoutSchema.safeParse({ ...base, ebarimtRecipient: "consumer", ebarimtConsumerNo: "123" }).success).toBe(false);
    const org = checkoutSchema.parse({
      ...base,
      ebarimtRecipient: "organization",
      ebarimtCustomerRegNo: "1234567",
      ebarimtConsumerNo: "12345678",
    });
    expect(org).toMatchObject({ ebarimtCustomerRegNo: "1234567", ebarimtConsumerNo: null });
  });

  it("rejects unknown districts in UB", () => {
    expect(checkoutSchema.safeParse({ ...base, district: "Хаа нэгтээ" }).success).toBe(false);
  });
});

describe("cartHashSource", () => {
  it("ignores line order but not content", () => {
    const d = checkoutSchema.parse(base);
    const a = cartHashSource([{ variantId: 1, qty: 1, priceMnt: 10 }, { variantId: 2, qty: 2, priceMnt: 5 }], d);
    const b = cartHashSource([{ variantId: 2, qty: 2, priceMnt: 5 }, { variantId: 1, qty: 1, priceMnt: 10 }], d);
    const c = cartHashSource([{ variantId: 1, qty: 2, priceMnt: 10 }, { variantId: 2, qty: 2, priceMnt: 5 }], d);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
