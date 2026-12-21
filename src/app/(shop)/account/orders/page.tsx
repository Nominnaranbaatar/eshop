import type { Metadata } from "next";
import Link from "next/link";
import { AccountOrderRow } from "@/components/account/order-row";
import { requireUser } from "@/lib/auth/session";
import { mn } from "@/lib/i18n/mn";
import { listAccountOrders } from "@/server/orders/view";

export const metadata: Metadata = { title: mn.account.allOrders, robots: { index: false } };

export default async function AccountOrdersPage() {
  const user = await requireUser("/account/orders");
  const orders = await listAccountOrders(user.id, 100);
  return (
    <div className="space-y-6">
      <Link href="/account" className="text-sm text-muted-foreground hover:underline">
        ← {mn.account.order.back}
      </Link>
      <h1 className="text-4xl">{mn.account.allOrders}</h1>
      {orders.length === 0 ? (
        <p className="text-muted-foreground">{mn.account.noOrders}</p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card px-5">
          {orders.map((o) => (
            <AccountOrderRow key={o.id} o={o} />
          ))}
        </ul>
      )}
    </div>
  );
}
