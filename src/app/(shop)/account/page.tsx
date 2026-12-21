import type { Metadata } from "next";
import Link from "next/link";
import { AccountOrderRow } from "@/components/account/order-row";
import { DeleteAccount } from "@/components/account/delete-account";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { getLastAddress, listAccountOrders } from "@/server/orders/view";

export const metadata: Metadata = { title: mn.account.title, robots: { index: false } };

const t = mn.account;

export default async function AccountPage() {
  const user = await requireUser("/account");
  const [orders, address] = await Promise.all([listAccountOrders(user.id, 3), getLastAddress(user.id)]);
  const recent = orders.slice(0, 2);

  return (
    <div className="space-y-8">
      <h1 className="text-4xl">{t.title}</h1>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="space-y-4 rounded-2xl border bg-card p-5">
          <h2 className="font-sans text-base font-medium">{t.profile}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{mn.auth.name}</dt>
            <dd>{user.name}</dd>
            <dt className="text-muted-foreground">{mn.auth.email}</dt>
            <dd className="break-all">{user.email}</dd>
          </dl>
          <SignOutButton />
        </section>
        <section className="space-y-3 rounded-2xl border bg-card p-5">
          <h2 className="font-sans text-base font-medium">{t.lastAddress}</h2>
          {address ? (
            <address className="text-sm leading-relaxed not-italic">
              {address.fullName} · {address.phone}
              <br />
              {address.province}, {address.district}, {address.khoroo}
              <br />
              {address.line}
            </address>
          ) : (
            <p className="text-sm text-muted-foreground">{t.noAddress}</p>
          )}
        </section>
      </div>

      <section className="rounded-2xl border bg-card p-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-sans text-base font-medium">{t.recentOrders}</h2>
          {orders.length > 2 && (
            <Link href="/account/orders" className="text-sm hover:underline">
              {t.allOrders} →
            </Link>
          )}
        </div>
        {recent.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-muted-foreground">{t.noOrders}</p>
            <Link href="/products" className={cn(buttonVariants(), "mt-4 rounded-full px-5")}>
              {t.startShopping}
            </Link>
          </div>
        ) : (
          <ul className="divide-y">
            {recent.map((o) => (
              <AccountOrderRow key={o.id} o={o} />
            ))}
          </ul>
        )}
      </section>

      <DeleteAccount email={user.email} />
    </div>
  );
}
