import { describe, expect, it } from "vitest";
import { lineTotal, receiptBody, receiptPayload, type ReceiptOrder } from "./ebarimt";

const order: ReceiptOrder = {
  id: 1042,
  totalMnt: 185_000,
  shippingMnt: 7_000,
  ebarimtRecipient: "citizen",
  ebarimtConsumerNo: null,
  ebarimtCustomerRegNo: null,
  items: [
    { name: "Аяга", qty: 2, unitPriceMnt: 89_000 },
  ],
};

describe("receiptBody", () => {
  it("itemizes products with shipping as a separate line", () => {
    const b = receiptBody(order, order.totalMnt);
    expect(b.items).toEqual([
      { name: "Аяга", qty: 2, unitPrice: 89_000 },
      { name: "Хүргэлт", qty: 1, unitPrice: 7_000 },
    ]);
    expect(lineTotal(b.items!)).toBe(b.amount);
    expect(b.name).toBeUndefined();
    expect(b.paymentCode).toBe("BANK_TRANSFER_QPAY");
  });

  it("omits the shipping line when shipping is free", () => {
    const b = receiptBody({ ...order, shippingMnt: 0, totalMnt: 178_000 }, 178_000);
    expect(b.items).toHaveLength(1);
  });

  it("re-issue after a partial refund is one line for the remaining amount", () => {
    const b = receiptBody(order, 100_000);
    expect(b.items).toBeUndefined();
    expect(b).toMatchObject({ amount: 100_000, name: "Maison ORD-1042" });
  });

  it("falls back to one line when line totals do not match", () => {
    expect(receiptBody({ ...order, totalMnt: 185_001 }, 185_001).items).toBeUndefined();
  });

  it("sets the recipient number for the chosen type only", () => {
    expect(receiptBody({ ...order, ebarimtRecipient: "organization", ebarimtCustomerRegNo: "1234567" }, order.totalMnt)).toMatchObject({ customerRegNo: "1234567" });
    expect(receiptBody({ ...order, ebarimtRecipient: "consumer", ebarimtConsumerNo: "12345678" }, order.totalMnt)).toMatchObject({ consumerNo: "12345678" });
    const citizen = receiptBody(order, order.totalMnt);
    expect(citizen.customerRegNo).toBeUndefined();
    expect(citizen.consumerNo).toBeUndefined();
  });

  it("payload is byte-stable", () => {
    expect(receiptPayload(receiptBody(order, order.totalMnt))).toBe(receiptPayload(receiptBody({ ...order }, order.totalMnt)));
  });
});
