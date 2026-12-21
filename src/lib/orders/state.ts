/**
 * Order status state machine (pure). Who may move an order where.
 *
 * - `paid` is set only by the system from a verified Verify.MN invoice (never by an admin).
 * - Admins drive fulfillment. Cancelling a paid order is done by recording a refund.
 * - A partial refund before delivery keeps the fulfillment status (the amount shows in
 *   refunded_mnt, so no stage is lost); after delivery it becomes `partially_refunded`.
 *   A full refund always ends in `refunded`.
 * - Customers may only cancel while `pending`.
 */

export const ORDER_STATUSES = [
  "pending",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
  "partially_refunded",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type Actor = "system" | "admin" | "customer";

/** Statuses in which money has been received and kept (fully or partly). */
export const PAID_STATUSES: readonly OrderStatus[] = ["paid", "processing", "shipped", "delivered", "partially_refunded"];

type Table = Partial<Record<OrderStatus, readonly OrderStatus[]>>;

const SYSTEM: Table = {
  pending: ["paid", "cancelled"],
  // Late payment that could re-reserve stock (§ markPaid).
  cancelled: ["paid", "refunded"],
  // Refund bookkeeping.
  paid: ["refunded"],
  processing: ["refunded"],
  shipped: ["refunded"],
  delivered: ["partially_refunded", "refunded"],
  partially_refunded: ["refunded"],
};

const ADMIN: Table = {
  pending: ["cancelled"],
  paid: ["processing"],
  processing: ["shipped"],
  shipped: ["delivered"],
};

const CUSTOMER: Table = {
  pending: ["cancelled"],
};

const TABLES: Record<Actor, Table> = { system: SYSTEM, admin: ADMIN, customer: CUSTOMER };

export function canTransition(from: OrderStatus, to: OrderStatus, actor: Actor): boolean {
  return TABLES[actor][from]?.includes(to) ?? false;
}

/** Next statuses an admin can pick from the order page. */
export function adminNextStatuses(from: OrderStatus): readonly OrderStatus[] {
  return ADMIN[from] ?? [];
}

/** Refunds can be recorded while money is held: paid-ish orders, or a cancelled order that was paid late. */
export function refundableStatus(status: OrderStatus, paymentStatus: string | null): boolean {
  if (PAID_STATUSES.includes(status)) return true;
  return status === "cancelled" && (paymentStatus === "paid_needs_refund" || paymentStatus === "paid");
}

/** Status after a refund brings the refunded total to `refunded` of `total`. */
export function statusAfterRefund(current: OrderStatus, refunded: number, total: number): OrderStatus {
  if (refunded >= total) return "refunded";
  return current === "delivered" ? "partially_refunded" : current;
}

export function isOrderStatus(v: string): v is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(v);
}
