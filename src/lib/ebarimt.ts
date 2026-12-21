/** eBarimt receipt bodies (pure). Prices are VAT-inclusive integer MNT. */
import { STORE_NAME } from "@/lib/config";
import { formatOrderNumber } from "@/lib/format";
import type { CreateReceiptBody, ReceiptItem } from "@/lib/verifymn/types";

export type ReceiptOrder = {
  id: number;
  totalMnt: number;
  shippingMnt: number;
  ebarimtRecipient: "citizen" | "consumer" | "organization";
  ebarimtConsumerNo: string | null;
  ebarimtCustomerRegNo: string | null;
  items: { name: string; qty: number; unitPriceMnt: number }[];
};

const MAX_LINES = 100;
const MAX_NAME = 100;

const clip = (s: string) => (s.length > MAX_NAME ? `${s.slice(0, MAX_NAME - 1)}…` : s);

/**
 * Body for the order's receipt. The full amount is itemized (shipping as its own line); a receipt
 * re-issued after a partial refund is a single line for the remaining amount, because the
 * refunded amount need not match whole items. Deterministic: a retry rebuilds identical bytes.
 */
export function receiptBody(order: ReceiptOrder, amount: number): CreateReceiptBody {
  const recipient =
    order.ebarimtRecipient === "organization" && order.ebarimtCustomerRegNo
      ? { customerRegNo: order.ebarimtCustomerRegNo }
      : order.ebarimtRecipient === "consumer" && order.ebarimtConsumerNo
        ? { consumerNo: order.ebarimtConsumerNo }
        : {};

  const items: ReceiptItem[] = order.items.map((i) => ({ name: clip(i.name), qty: i.qty, unitPrice: i.unitPriceMnt }));
  if (order.shippingMnt > 0) items.push({ name: "Хүргэлт", qty: 1, unitPrice: order.shippingMnt });
  const itemized = amount === order.totalMnt && items.length <= MAX_LINES && lineTotal(items) === amount;

  return itemized
    ? { amount, items, ...recipient, paymentCode: "BANK_TRANSFER_QPAY" }
    : { amount, name: clip(`${STORE_NAME} ${formatOrderNumber(order.id)}`), ...recipient, paymentCode: "BANK_TRANSFER_QPAY" };
}

export function lineTotal(items: ReceiptItem[]): number {
  return items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
}

/** Canonical JSON (fixed key order) so the same Idempotency-Key always carries the same bytes. */
export function receiptPayload(body: CreateReceiptBody): string {
  return JSON.stringify({
    amount: body.amount,
    name: body.name,
    items: body.items?.map((i) => ({ name: i.name, qty: i.qty, unitPrice: i.unitPrice })),
    customerRegNo: body.customerRegNo,
    consumerNo: body.consumerNo,
    paymentCode: body.paymentCode,
  });
}
