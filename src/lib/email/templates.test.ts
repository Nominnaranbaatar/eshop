import { describe, expect, it } from "vitest";
import {
  adminAlertEmail,
  deliveredEmail,
  esc,
  orderConfirmationEmail,
  receiptEmail,
  refundEmail,
  shippedEmail,
  type EmailOrder,
} from "./templates";

const order: EmailOrder = {
  id: 1042,
  fullName: `Бат <script>alert(1)</script>`,
  createdAt: "2026-12-20T03:00:00.000Z",
  items: [
    { name: "Арк хушган хажуугийн ширээ", qty: 2, unitPriceMnt: 189_000, options: { color: "Walnut", size: null } },
    { name: "Мерино цамц", qty: 1, unitPriceMnt: 249_000, options: { color: null, size: "M" } },
  ],
  subtotalMnt: 627_000,
  shippingMnt: 0,
  taxMnt: 57_000,
  totalMnt: 627_000,
  shippingMethod: "ub_standard",
  address: { province: "Улаанбаатар", district: "Сүхбаатар", khoroo: "1-р хороо", line: "10-р байр, 25 тоот", phone: "99112233" },
};
const url = "https://shop.test/account/orders/1042";

describe("email templates", () => {
  it("escapes HTML special characters", () => {
    expect(esc(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });

  it("confirmation: order number, items, totals, address; customer input is escaped", () => {
    const m = orderConfirmationEmail(order, url);
    expect(m.subject).toBe("ORD-1042 захиалга баталгаажлаа — Maison");
    expect(m.html).toContain("Арк хушган хажуугийн ширээ");
    expect(m.html).toContain("378,000₮");
    expect(m.html).toContain("627,000₮");
    expect(m.html).toContain("Үнэгүй");
    expect(m.html).toContain("Хушга"); // colour translated
    expect(m.html).toContain(url);
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.text).toContain("ORD-1042");
    expect(m.text).toContain("Сүхбаатар");
    expect(m.text).not.toContain("сугалаа");
  });

  it("confirmation carries the eBarimt lottery number only when given", () => {
    expect(orderConfirmationEmail(order, url, { lottery: "AB123456" }).text).toContain("AB123456");
    expect(orderConfirmationEmail(order, url, { lottery: null }).html).not.toContain("сугалаа");
  });

  it("receipt, shipped, delivered, refund, alert", () => {
    expect(receiptEmail(1042, "ZZ999", url).html).toContain("ZZ999");
    const s = shippedEmail(order, { carrier: "Монгол Шуудан", trackingNumber: "MS1" }, url);
    expect(s.subject).toContain("ORD-1042");
    expect(s.text).toContain("Монгол Шуудан · MS1");
    expect(s.text).toContain("1–3 хоногт");
    expect(shippedEmail(order, { carrier: null, trackingNumber: null }, url).text).not.toContain("Хүргэлтийн мэдээлэл");
    expect(deliveredEmail(order, url).subject).toBe("ORD-1042 захиалга хүргэгдлээ");
    expect(refundEmail(order, 50_000, url).subject).toContain("50,000₮");
    const a = adminAlertEmail("AMOUNT_MISMATCH", "msg", "https://shop.test/admin/orders/1042", 1042);
    expect(a.subject).toBe("[Maison] ORD-1042: AMOUNT_MISMATCH");
    expect(adminAlertEmail("X", "m", "https://shop.test/admin").subject).toBe("[Maison] X");
  });
});
