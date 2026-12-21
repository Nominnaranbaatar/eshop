import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { HeartIcon, SearchIcon, UserIcon } from "lucide-react";
import { CartButton, CartLink } from "@/components/shop/cart-button";
import { Logo } from "@/components/shop/logo";
import { MobileNav } from "@/components/shop/mobile-nav";
import { FREE_SHIPPING_THRESHOLD_MNT, GIFTS_UNDER_MNT } from "@/lib/config";
import { formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { getCategories } from "@/server/catalog";

export const NAV_LINKS = [
  { href: "/products", label: mn.nav.shopAll },
  { href: "/products?sort=newest", label: mn.nav.newIn },
  { href: `/products?maxPrice=${GIFTS_UNDER_MNT}`, label: mn.nav.giftsUnder(formatMnt(GIFTS_UNDER_MNT)) },
  { href: "/compare", label: mn.nav.compare },
];

function SearchForm({ className }: { className?: string }) {
  return (
    <Form action="/products" role="search" className={className}>
      <label className="relative block">
        <span className="sr-only">{mn.header.search}</span>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          name="q"
          maxLength={100}
          placeholder={mn.header.searchPlaceholder}
          className="h-9 w-full rounded-full border border-input bg-card pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
        />
      </label>
    </Form>
  );
}

/** Static shell: no session read here, so every page's header prerenders. */
export async function SiteHeader() {
  const categories = await getCategories();
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-backdrop-filter:bg-background/75">
      <p className="bg-primary px-4 py-2 text-center text-xs text-primary-foreground">
        {mn.header.announcement(formatMnt(FREE_SHIPPING_THRESHOLD_MNT))}
      </p>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <MobileNav links={[...NAV_LINKS, { href: "/wishlist", label: mn.wishlist.title }]} categories={categories.map((c) => ({ slug: c.slug, name: c.name }))} />
        <Logo />
        <nav aria-label={mn.header.menu} className="ml-6 hidden items-center gap-6 text-sm lg:flex">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <SearchForm className="mr-1 hidden w-64 md:block" />
          <Link
            href="/wishlist"
            prefetch={false}
            aria-label={mn.wishlist.title}
            className="hidden size-9 items-center justify-center rounded-full hover:bg-muted sm:inline-flex"
          >
            <HeartIcon className="size-5" />
          </Link>
          <Link
            href="/account"
            prefetch={false}
            aria-label={mn.header.account}
            className="inline-flex size-9 items-center justify-center rounded-full hover:bg-muted"
          >
            <UserIcon className="size-5" />
          </Link>
          <Suspense fallback={<CartLink count={null} />}>
            <CartButton />
          </Suspense>
        </div>
      </div>
      <div className="border-t px-4 py-2 md:hidden">
        <SearchForm />
      </div>
    </header>
  );
}
