import type { Metadata } from "next";
import Link from "next/link";
import { LegalBlocks } from "@/components/shop/legal-blocks";
import { COMPANY } from "@/lib/config";
import { mn } from "@/lib/i18n/mn";
import { contactLines, HELP_FAQ, LEGAL_DOCS } from "@/lib/legal/content";

export const metadata: Metadata = {
  title: mn.help.title,
  description: mn.help.description,
  alternates: { canonical: "/help" },
};

export default function HelpPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="text-4xl tracking-tight">{mn.help.title}</h1>
      <p className="mt-2 text-muted-foreground">{mn.help.description}</p>

      <div className="mt-10 divide-y rounded-3xl border">
        {HELP_FAQ.map((f) => (
          <details key={f.id} id={f.id} className="group scroll-mt-28 px-5 py-4 open:pb-5 sm:px-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
              {f.q}
              <span aria-hidden="true" className="text-xl leading-none text-muted-foreground transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <div className="mt-3">
              <LegalBlocks blocks={f.a} />
            </div>
          </details>
        ))}
      </div>

      <section className="mt-12 rounded-3xl bg-muted px-6 py-8">
        <h2 className="font-sans text-lg font-medium">{mn.help.contactTitle}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{COMPANY.legalName}</p>
        <ul className="mt-3 space-y-1 text-[15px]">
          {contactLines().map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>

      <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
        {Object.values(LEGAL_DOCS).map((d) => (
          <li key={d.slug}>
            <Link href={`/legal/${d.slug}`} className="underline-offset-4 hover:text-foreground hover:underline">
              {d.title}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
