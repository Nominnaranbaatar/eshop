"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { STORE_NAME } from "@/lib/config";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/admin", label: mn.admin.nav.dashboard, exact: true },
  { href: "/admin/orders", label: mn.admin.nav.orders },
  { href: "/admin/products", label: mn.admin.nav.products },
  { href: "/admin/inventory", label: mn.admin.nav.inventory },
] as const;

export function AdminNav() {
  return <AdminNavFrame path={usePathname()} />;
}

/** Same markup without the active state: the Suspense fallback while the URL is not known yet. */
export function AdminNavFrame({ path }: { path: string | null }) {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 overflow-x-auto px-4 sm:px-6">
        <Link href="/admin" className="shrink-0 font-heading text-lg">
          <span className="tracking-[0.2em] uppercase">{STORE_NAME}</span> · {mn.admin.title}
        </Link>
        <nav className="flex gap-1 text-sm" aria-label={mn.admin.title}>
          {LINKS.map((l) => {
            const active = path !== null && ("exact" in l ? path === l.href : path.startsWith(l.href));
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn("rounded-full px-3 py-1.5 whitespace-nowrap hover:bg-muted", active && "bg-muted font-medium")}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
        <Link href="/" className="ml-auto shrink-0 text-sm text-muted-foreground hover:underline">
          {mn.admin.nav.store}
        </Link>
      </div>
    </header>
  );
}
