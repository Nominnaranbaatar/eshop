import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon, ReceiptTextIcon, ShieldCheckIcon, TruckIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ProductGrid } from "@/components/shop/product-card";
import { catalogHref, EMPTY_QUERY } from "@/lib/catalog/query";
import { ScrollHero } from "@/components/shop/scroll-hero";
import { CATEGORY_IMAGES, GIFTS_UNDER_MNT, HOME_IMAGES } from "@/lib/config";
import { formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { getCategories, listProducts } from "@/server/catalog";

/** Real photo from config, or the built-in illustration until one is provided. */
const img = (photo: string | null, fallback: string) => photo ?? `/placeholder/${fallback}.svg`;

function SectionHeading({ title, href }: { title: string; href?: string }) {
  return (
    <div className="mb-8 flex items-end justify-between gap-4">
      <h2 className="text-3xl tracking-tight sm:text-4xl">{title}</h2>
      {href && (
        <Link
          href={href}
          className="group inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          {mn.home.viewAll}
          <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}

const PROMISE_ICONS = [TruckIcon, ShieldCheckIcon, ReceiptTextIcon];

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const [categories, featured, newest] = await Promise.all([
    getCategories(),
    listProducts({ ...EMPTY_QUERY, sort: "featured" }, 4),
    listProducts({ ...EMPTY_QUERY, sort: "newest" }, 8),
  ]);
  const t = mn.home;

  const heroInner = (
    <>
      <Image
        src={img(HOME_IMAGES.hero, "hero/1")}
        alt=""
        fill
        priority
        sizes="100vw"
        className="-z-20 object-cover object-[70%_center]"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/60 via-black/15 to-transparent md:bg-gradient-to-r md:from-black/55 md:via-black/15" />
      <div className="mx-auto w-full max-w-7xl px-4 pt-32 pb-12 text-white sm:px-6 md:pb-20">
        <div className="max-w-xl space-y-6">
          <p className="text-xs tracking-[0.25em] text-white/80 uppercase">{t.heroEyebrow}</p>
          <h1 className="text-5xl leading-[1.02] tracking-tight sm:text-7xl">{t.heroTitle}</h1>
          <p className="max-w-md text-lg text-white/85">{t.heroBody}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/products"
              className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-full bg-white px-7 text-foreground hover:bg-white/90")}
            >
              {t.heroCta}
              <ArrowRightIcon />
            </Link>
            <Link
              href={catalogHref(EMPTY_QUERY, { sort: "newest" })}
              className="inline-flex h-12 items-center rounded-full border border-white/60 px-7 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/10"
            >
              {t.heroSecondary}
            </Link>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <main className="flex-1">
      {/* Hero: full-bleed photo (or scroll-scrubbed video), copy on a soft gradient */}
      {HOME_IMAGES.heroVideo ? (
        <ScrollHero video={HOME_IMAGES.heroVideo} poster={HOME_IMAGES.hero ?? undefined}>
          {heroInner}
        </ScrollHero>
      ) : (
        <section className="relative isolate flex min-h-[78svh] items-end overflow-hidden bg-muted md:min-h-[86svh]">
          {heroInner}
        </section>
      )}

      {/* Promise strip */}
      <section className="border-b">
        <h2 className="sr-only">{t.promiseTitle}</h2>
        <ul className="mx-auto grid max-w-7xl gap-4 px-4 py-6 sm:grid-cols-3 sm:px-6">
          {t.promises.map((p, i) => {
            const Icon = PROMISE_ICONS[i]!;
            return (
              <li key={p.title} className="flex items-center gap-3 text-sm">
                <Icon className="size-5 shrink-0 text-caramel" />
                <span>
                  <span className="font-medium">{p.title}</span>
                  <span className="text-muted-foreground"> — {p.body}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Categories: large photo tiles */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <SectionHeading title={t.categoriesTitle} href="/products" />
        <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
          {categories.map((c) => (
            <li key={c.slug}>
              <Link
                href={catalogHref(EMPTY_QUERY, { category: c.slug })}
                className="group relative block aspect-4/5 overflow-hidden rounded-2xl bg-muted sm:aspect-square lg:aspect-4/3"
              >
                {(CATEGORY_IMAGES[c.slug] ?? c.imageUrl) && (
                  <Image
                    src={CATEGORY_IMAGES[c.slug] ?? c.imageUrl!}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 31vw, 48vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-4 text-white sm:p-6">
                  <div className="min-w-0">
                    <p className="font-heading text-xl sm:text-2xl">{c.name}</p>
                    <p className="line-clamp-1 hidden text-sm text-white/80 sm:block">{c.description}</p>
                  </div>
                  <ArrowRightIcon className="size-5 shrink-0 transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Featured */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <SectionHeading title={t.featuredTitle} href="/products" />
        <ProductGrid products={featured.items} columns={4} />
      </section>

      {/* Story: photo + copy */}
      <section className="bg-secondary/60">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-20 sm:px-6 md:grid-cols-2 lg:gap-20">
          <div className="relative aspect-4/5 overflow-hidden rounded-3xl bg-muted">
            <Image
              src={img(HOME_IMAGES.story, "ceramics-story/2")}
              alt=""
              fill
              sizes="(min-width: 768px) 45vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="max-w-md space-y-6">
            <p className="text-xs tracking-[0.25em] text-muted-foreground uppercase">{t.storyEyebrow}</p>
            <h2 className="text-4xl leading-tight tracking-tight sm:text-5xl">{t.storyTitle}</h2>
            <p className="text-lg leading-relaxed text-muted-foreground">{t.storyBody}</p>
            <Link href="/products" className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-full px-7")}>
              {t.storyCta}
              <ArrowRightIcon />
            </Link>
          </div>
        </div>
      </section>

      {/* Promo tiles */}
      <section className="mx-auto grid max-w-7xl gap-4 px-4 py-20 sm:px-6 md:grid-cols-2 md:gap-6">
        {[
          {
            href: catalogHref(EMPTY_QUERY, { maxPrice: GIFTS_UNDER_MNT }),
            title: mn.nav.giftsUnder(formatMnt(GIFTS_UNDER_MNT)),
            body: t.giftsBody,
            src: img(HOME_IMAGES.gifts, "mug-gifts/3"),
          },
          {
            href: catalogHref(EMPTY_QUERY, { sort: "newest" }),
            title: t.newTitle,
            body: t.newBody,
            src: img(HOME_IMAGES.newIn, "lamp-new/2"),
          },
        ].map((tile) => (
          <Link key={tile.href} href={tile.href} className="group relative block aspect-3/2 overflow-hidden rounded-3xl bg-muted">
            <Image
              src={tile.src}
              alt=""
              fill
              sizes="(min-width: 768px) 45vw, 100vw"
              className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-8">
              <p className="font-heading text-3xl tracking-tight">{tile.title}</p>
              <p className="mt-1 text-white/85">{tile.body}</p>
              <span className="mt-4 inline-flex items-center gap-1 border-b border-white/70 pb-0.5 text-sm font-medium">
                {t.shopNow}
                <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </Link>
        ))}
      </section>

      {/* New */}
      <section className="mx-auto max-w-7xl px-4 pb-24 sm:px-6">
        <SectionHeading title={t.newTitle} href={catalogHref(EMPTY_QUERY, { sort: "newest" })} />
        <ProductGrid products={newest.items} columns={4} />
      </section>
    </main>
  );
}
