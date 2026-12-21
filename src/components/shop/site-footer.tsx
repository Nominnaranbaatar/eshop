import Link from "next/link";
import { Logo } from "@/components/shop/logo";
import { COMPANY, GIFTS_UNDER_MNT, STORE_NAME } from "@/lib/config";
import { formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";

/** Always espresso: the only place the `.dark` token set is used. */
const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: mn.footer.shop,
    links: [
      { href: "/products", label: mn.nav.shopAll },
      { href: "/products?sort=newest", label: mn.nav.newIn },
      { href: `/products?maxPrice=${GIFTS_UNDER_MNT}`, label: mn.nav.giftsUnder(formatMnt(GIFTS_UNDER_MNT)) },
    ],
  },
  {
    title: mn.footer.account,
    links: [
      { href: "/account", label: mn.account.title },
      { href: "/auth/sign-in", label: mn.auth.signIn.submit },
    ],
  },
  {
    title: mn.footer.help,
    links: [
      { href: "/help", label: mn.help.title },
      { href: "/help#shipping", label: mn.help.shipping },
      { href: "/legal/returns", label: mn.legal.returns },
      { href: "/legal/privacy", label: mn.legal.privacy },
      { href: "/legal/terms", label: mn.legal.terms },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="dark mt-auto bg-background text-foreground">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
        <div className="space-y-3">
          <Logo />
          <p className="text-sm text-muted-foreground">{mn.footer.securePayments}</p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h3 className="mb-3 font-sans text-sm font-medium">{col.title}</h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-7xl px-4 py-6 text-xs text-muted-foreground sm:px-6">
          © {STORE_NAME} · {COMPANY.legalName}
        </p>
      </div>
    </footer>
  );
}
