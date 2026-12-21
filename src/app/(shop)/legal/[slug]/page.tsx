import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LegalBlocks } from "@/components/shop/legal-blocks";
import { LEGAL_UPDATED_AT } from "@/lib/config";
import { formatDate } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { LEGAL_DOCS, type LegalSlug } from "@/lib/legal/content";

const docFor = (slug: string) => (Object.hasOwn(LEGAL_DOCS, slug) ? LEGAL_DOCS[slug as LegalSlug] : null);

export function generateStaticParams() {
  return Object.keys(LEGAL_DOCS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[slug]">): Promise<Metadata> {
  const doc = docFor((await params).slug);
  if (!doc) return { title: mn.notFound.title, robots: { index: false } };
  return { title: doc.title, description: doc.description, alternates: { canonical: `/legal/${doc.slug}` } };
}

export default async function LegalPage({ params }: PageProps<"/legal/[slug]">) {
  const doc = docFor((await params).slug);
  if (!doc) notFound();

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
      <div className="grid gap-10 lg:grid-cols-[220px_1fr] lg:gap-16">
        <nav aria-label={mn.legal.nav} className="lg:sticky lg:top-28 lg:self-start">
          <ul className="flex flex-wrap gap-2 text-sm lg:flex-col lg:gap-1">
            {Object.values(LEGAL_DOCS).map((d) => (
              <li key={d.slug}>
                <Link
                  href={`/legal/${d.slug}`}
                  aria-current={d.slug === doc.slug ? "page" : undefined}
                  className="block rounded-full border px-3 py-1.5 text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground lg:rounded-lg lg:border-transparent lg:px-2 lg:aria-[current=page]:border-transparent lg:aria-[current=page]:bg-muted"
                >
                  {d.title}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/help" className="block rounded-full border px-3 py-1.5 text-muted-foreground hover:text-foreground lg:rounded-lg lg:border-transparent lg:px-2">
                {mn.help.title}
              </Link>
            </li>
          </ul>
        </nav>

        <article className="max-w-3xl">
          <h1 className="text-4xl tracking-tight">{doc.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{mn.legal.updated(formatDate(LEGAL_UPDATED_AT))}</p>
          <div className="mt-10 space-y-10">
            {doc.sections.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-28">
                <h2 className="mb-3 font-sans text-lg font-medium">{s.heading}</h2>
                <LegalBlocks blocks={s.blocks} />
              </section>
            ))}
          </div>
        </article>
      </div>
    </main>
  );
}
