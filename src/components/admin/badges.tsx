import { mn } from "@/lib/i18n/mn";
import type { OrderStatus } from "@/lib/orders/state";
import { cn } from "@/lib/utils";

/** Status is always text + tone (never color alone). */
const TONE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  paid: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  processing: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  shipped: "bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200",
  delivered: "bg-muted text-foreground",
  cancelled: "bg-muted text-muted-foreground",
  refunded: "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
  partially_refunded: "bg-rose-50 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", TONE[status])}>{mn.admin.status[status]}</span>;
}

const PAY_TONE: Record<string, string> = {
  paid_needs_refund: "text-destructive font-medium",
  amount_mismatch: "text-destructive font-medium",
  create_failed: "text-destructive",
};

export function PaymentStatusText({ status }: { status: string | null }) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  const label = (mn.admin.paymentStatus as Record<string, string>)[status] ?? status;
  return <span className={cn("text-xs whitespace-nowrap", PAY_TONE[status] ?? "text-muted-foreground")}>{label}</span>;
}
