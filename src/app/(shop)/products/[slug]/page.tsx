import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronRightIcon } from "lucide-react";
import { ProductGallery } from "@/components/shop/product-gallery";
import { ProductGrid, RatingStars } from "@/components/shop/product-card";
import { VariantPicker } from "@/components/shop/variant-picker";
import { ListToggles } from "@/components/shop/list-toggles";
import { ReviewForm } from "@/components/shop/review-form";
import { getSessionUser } from "@/lib/auth/session";
import { signInUrl } from "@/lib/auth/safe-next";
import { canReview, getMyReview } from "@/server/reviews";
import { getCompareIds, isInWishlist } from "@/server/lists";
import { catalogHref, EMPTY_QUERY } from "@/lib/catalog/query";
import { FREE_SHIPPING_THRESHOLD_MNT, SHIPPING } from "@/lib/config";
import { formatDate, formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { jsonLd, siteUrl } from "@/lib/seo/site";
import { getActiveProductSlugs, getProduct, getProductReviews, getRelatedProducts } from "@/server/catalog";

export async function generateStaticParams() {
  const slugs = await getActiveProductSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) return { title: mn.notFound.title, robots: { index: false } };
  const description = product.seoDescription ?? product.description;
  const image = product.media.find((m) => m.type === "image");
  return {
    title: product.seoTitle ?? product.name,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.name,
      description,
      type: "website",
      // Placeholder SVGs are not valid OG images: fall back to the site share image.
      images: image && !image.url.endsWith(".svg") ? [{ url: image.url, alt: image.alt }] : ["/opengraph-image"],
    },
  };
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();

  const [reviews, related] = await Promise.all([
    getProductReviews(product.id),
    getRelatedProducts(product.category.slug, product.slug),
  ]);
  const images = product.media.filter((m) => m.type === "image");
  const prices = product.variants.map((v) => v.priceMnt);
  const structured = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.seoDescription ?? product.description,
    sku: product.variants[0]?.sku,
    brand: { "@type": "Brand", name: product.brand },
    category: product.category.name,
    image: images.filter((m) => !m.url.endsWith(".svg")).map((m) => (m.url.startsWith("/") ? `${siteUrl()}${m.url}` : m.url)),
    // No aggregateRating: development data contains sample reviews, which must never reach search engines.
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "MNT",
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: product.variants.length,
      availability: product.variants.some((v) => v.stock > 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `${siteUrl()}/products/${product.slug}`,
    },
  };

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />
      <nav aria-label="Замчлал" className="mb-6">
        <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          {[
            { href: "/", label: mn.product.breadcrumbHome },
            { href: "/products", label: mn.catalog.title },
            { href: catalogHref(EMPTY_QUERY, { category: product.category.slug }), label: product.category.name },
          ].map((c, i) => (
            <li key={c.href} className="inline-flex items-center gap-1">
              {i > 0 && <ChevronRightIcon className="size-3" aria-hidden="true" />}
              <Link href={c.href} className="hover:text-foreground">
                {c.label}
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16">
        <ProductGallery name={product.name} media={images} />

        <div className="space-y-8 lg:sticky lg:top-28 lg:self-start">
          <div className="space-y-3">
            <h1 className="text-4xl leading-tight tracking-tight">{product.name}</h1>
            {product.ratingCount > 0 && (
              <a href="#reviews" className="inline-flex">
                <RatingStars value={product.ratingAvg} count={product.ratingCount} className="text-sm" />
              </a>
            )}
          </div>

          <VariantPicker variants={product.variants} colors={product.colors} />

          <Suspense fallback={<ListToggles productId={product.id} slug={product.slug} saved={false} compared={false} disabled />}>
            <ProductListToggles productId={product.id} slug={product.slug} />
          </Suspense>

          <p className="leading-relaxed text-muted-foreground">{product.description}</p>

          <div className="divide-y border-y">
            {product.highlights.length > 0 && (
              <details className="group py-4" open>
                <summary className="cursor-pointer list-none font-medium">{mn.product.highlights}</summary>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {product.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </details>
            )}
            {product.specs.length > 0 && (
              <details className="py-4">
                <summary className="cursor-pointer list-none font-medium">{mn.product.specs}</summary>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                  {product.specs.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            <details className="py-4">
              <summary className="cursor-pointer list-none font-medium">{mn.product.shipping}</summary>
              <p className="mt-3 text-sm text-muted-foreground">
                {mn.product.shippingBody(
                  formatMnt(SHIPPING.ub_standard.priceMnt),
                  formatMnt(SHIPPING.ub_express.priceMnt),
                  formatMnt(SHIPPING.countryside.priceMnt),
                  formatMnt(FREE_SHIPPING_THRESHOLD_MNT),
                )}
              </p>
            </details>
          </div>
        </div>
      </div>

      <section id="reviews" className="mt-20 scroll-mt-28">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-3xl tracking-tight">{mn.product.reviews}</h2>
          {product.ratingCount > 0 && (
            <div className="flex items-center gap-3">
              <span className="font-heading text-3xl tabular-nums">{product.ratingAvg.toFixed(1)}</span>
              <RatingStars value={product.ratingAvg} />
              <span className="text-sm text-muted-foreground">{mn.product.reviewCount(product.ratingCount)}</span>
            </div>
          )}
        </div>
        <div className="mb-8 max-w-2xl">
          <Suspense fallback={null}>
            <ProductReviewSlot productId={product.id} slug={product.slug} />
          </Suspense>
        </div>
        {reviews.length === 0 ? (
          <p className="text-muted-foreground">{mn.product.noReviews}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {reviews.map((r) => (
              <li key={r.id} className="space-y-2 rounded-2xl border bg-card p-5">
                <div className="flex items-center justify-between gap-2">
                  <RatingStars value={r.rating} />
                  <time className="text-xs text-muted-foreground" dateTime={new Date(r.createdAt).toISOString()}>
                    {formatDate(r.createdAt)}
                  </time>
                </div>
                {r.title && <p className="font-medium">{r.title}</p>}
                <p className="text-sm leading-relaxed text-muted-foreground">{r.body}</p>
                <p className="text-xs">{r.authorName}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {related.length > 0 && (
        <section className="mt-20">
          <h2 className="mb-8 text-3xl tracking-tight">{mn.product.related}</h2>
          <ProductGrid products={related.slice(0, 3)} />
        </section>
      )}
    </main>
  );
}

/** Per-visitor state (session + compare cookie): a dynamic hole in the prerendered page. */
async function ProductListToggles({ productId, slug }: { productId: number; slug: string }) {
  const [user, compareIds] = await Promise.all([getSessionUser(), getCompareIds()]);
  const saved = user ? await isInWishlist(user.id, productId) : false;
  return <ListToggles productId={productId} slug={slug} saved={saved} compared={compareIds.includes(productId)} />;
}

/** Per-visitor: only buyers with a delivered order see the form (the server re-checks on save). */
async function ProductReviewSlot({ productId, slug }: { productId: number; slug: string }) {
  const user = await getSessionUser();
  if (!user) {
    return (
      <p className="text-sm text-muted-foreground">
        <Link href={signInUrl(`/products/${slug}#reviews`)} prefetch={false} className="underline underline-offset-4">
          {mn.product.review.signIn}
        </Link>
      </p>
    );
  }
  if (!(await canReview(user.id, productId))) return <p className="text-sm text-muted-foreground">{mn.product.review.notEligible}</p>;
  return <ReviewForm productId={productId} existing={await getMyReview(user.id, productId)} />;
}
