/** Checkout rules (pure, shared by the form and the server). Money: integer MNT, VAT included. */
import { z } from "zod";
import { CHECKOUT, FREE_SHIPPING_THRESHOLD_MNT, SHIPPING, type ShippingMethod } from "@/lib/config";
import { PROVINCES, UB, UB_DISTRICTS } from "@/lib/mongolia";

export const SHIPPING_METHODS = Object.keys(SHIPPING) as ShippingMethod[];

export function allowedMethods(province: string): ShippingMethod[] {
  return province === UB ? ["ub_standard", "ub_express"] : ["countryside"];
}

export function shippingFee(method: ShippingMethod, subtotal: number): number {
  if (method === "ub_standard" && subtotal >= FREE_SHIPPING_THRESHOLD_MNT) return 0;
  return SHIPPING[method].priceMnt;
}

/** VAT contained in a VAT-inclusive amount (10%). */
export function vatOf(total: number): number {
  return Math.round((total * 10) / 110);
}

export function orderTotals(subtotal: number, method: ShippingMethod) {
  const shipping = shippingFee(method, subtotal);
  const total = subtotal + shipping;
  return { subtotal, shipping, total, vat: vatOf(total) };
}

export function amountAllowed(total: number): boolean {
  return total >= CHECKOUT.minAmountMnt && total <= CHECKOUT.maxAmountMnt;
}

/** "+976 9911-2233" → "99112233"; null when not 8 digits. */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-()]/g, "").replace(/^\+?976/, "");
  return /^[1-9]\d{7}$/.test(digits) ? digits : null;
}

const text = (max: number) => z.string().trim().min(1).max(max);

export const checkoutSchema = z
  .object({
    fullName: text(80),
    phone: z.string().transform((v, ctx) => {
      const p = normalizePhone(v);
      if (!p) ctx.addIssue({ code: "custom", message: "phone" });
      return p ?? "";
    }),
    province: z.enum(PROVINCES),
    district: text(60),
    khoroo: text(40),
    line: text(200),
    shippingMethod: z.enum(SHIPPING_METHODS as [ShippingMethod, ...ShippingMethod[]]),
    ebarimtRecipient: z.enum(["citizen", "consumer", "organization"]),
    ebarimtConsumerNo: z.string().trim().optional(),
    ebarimtCustomerRegNo: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    if (!allowedMethods(v.province).includes(v.shippingMethod)) {
      ctx.addIssue({ code: "custom", path: ["shippingMethod"], message: "shippingMethod" });
    }
    if (v.province === UB && !(UB_DISTRICTS as readonly string[]).includes(v.district)) {
      ctx.addIssue({ code: "custom", path: ["district"], message: "district" });
    }
    if (v.ebarimtRecipient === "consumer" && !/^\d{8}$/.test(v.ebarimtConsumerNo ?? "")) {
      ctx.addIssue({ code: "custom", path: ["ebarimtConsumerNo"], message: "consumerNo" });
    }
    if (v.ebarimtRecipient === "organization" && !/^\d{7}$/.test(v.ebarimtCustomerRegNo ?? "")) {
      ctx.addIssue({ code: "custom", path: ["ebarimtCustomerRegNo"], message: "regNo" });
    }
  })
  .transform((v) => ({
    ...v,
    // Only keep the number that matches the chosen recipient.
    ebarimtConsumerNo: v.ebarimtRecipient === "consumer" ? v.ebarimtConsumerNo! : null,
    ebarimtCustomerRegNo: v.ebarimtRecipient === "organization" ? v.ebarimtCustomerRegNo! : null,
  }));

export type CheckoutInput = z.input<typeof checkoutSchema>;
export type CheckoutData = z.output<typeof checkoutSchema>;

/** Canonical string hashed into orders.cart_hash (double-submit guard). Order-independent. */
export function cartHashSource(lines: { variantId: number; qty: number; priceMnt: number }[], data: CheckoutData) {
  const sorted = [...lines].sort((a, b) => a.variantId - b.variantId).map((l) => [l.variantId, l.qty, l.priceMnt]);
  return JSON.stringify([
    sorted,
    data.shippingMethod,
    [data.fullName, data.phone, data.province, data.district, data.khoroo, data.line],
    [data.ebarimtRecipient, data.ebarimtConsumerNo, data.ebarimtCustomerRegNo],
  ]);
}
