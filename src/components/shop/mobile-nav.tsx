"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MenuIcon, XIcon } from "lucide-react";
import { mn } from "@/lib/i18n/mn";

type Props = {
  links: { href: string; label: string }[];
  categories: { slug: string; name: string }[];
};

export function MobileNav({ links, categories }: Props) {
  // Links close the panel themselves (onClick), so no pathname subscription is needed.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label={mn.header.menu}
        aria-expanded={open}
        aria-controls="mobile-nav"
        onClick={() => setOpen(true)}
        className="-ml-2 inline-flex size-9 items-center justify-center rounded-full hover:bg-muted"
      >
        <MenuIcon className="size-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" id="mobile-nav">
          <button
            type="button"
            aria-label={mn.header.closeMenu}
            className="absolute inset-0 bg-foreground/30"
            onClick={() => setOpen(false)}
          />
          <nav className="absolute inset-y-0 left-0 flex w-80 max-w-[85vw] flex-col gap-8 overflow-y-auto bg-background p-6 shadow-xl">
            <button
              type="button"
              aria-label={mn.header.closeMenu}
              onClick={() => setOpen(false)}
              className="-ml-2 inline-flex size-9 items-center justify-center rounded-full hover:bg-muted"
            >
              <XIcon className="size-5" />
            </button>
            <ul className="space-y-4 font-heading text-2xl">
              {links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} onClick={() => setOpen(false)}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div>
              <p className="mb-3 text-xs tracking-wider text-muted-foreground uppercase">{mn.header.categories}</p>
              <ul className="space-y-3">
                {categories.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/products?category=${c.slug}`} onClick={() => setOpen(false)}>
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
