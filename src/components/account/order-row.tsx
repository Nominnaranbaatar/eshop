import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, formatMnt, formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { isPayable, type AccountOrder } from "@/server/orders/view";

const t = mn.account;

export function AccountOrderRow({ o }: { o: AccountOrder }) {
  const payable = isPayable(o);
  return (
    <li className="flex flex-wrap items-center gap-4 py-4" data-testid="account-order">
      <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-muted">
        {o.firstImage && <Image src={o.firstImage} alt="" fill sizes="56px" className="object-cover" />}
      </span>
      <div className="min-w-0 flex-1">
        <Link href={`/account/orders/${o.id}`} className="font-medium hover:underline">
          {formatOrderNumber(o.id)}
        </Link>
        <p className="text-sm text-muted-foreground">
          {formatDate(o.createdAt)} · {t.items(o.itemCount)} · {t.status[o.status as keyof typeof t.status] ?? o.status}
        </p>
      </div>
      <span className="tabular-nums">{formatMnt(o.totalMnt)}</span>
      {payable ? (
        <Link href={`/checkout/pay/${o.id}`} prefetch={false} className={cn(buttonVariants(), "rounded-full px-4")}>
          {t.continuePayment}
        </Link>
      ) : (
        <Link href={`/account/orders/${o.id}`} className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-4")}>
          {t.viewOrder}
        </Link>
      )}
    </li>
  );
}
