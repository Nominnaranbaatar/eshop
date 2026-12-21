import type { MetadataRoute } from "next";
import { LEGAL_DOCS } from "@/lib/legal/content";
import { siteUrl } from "@/lib/seo/site";
import { getActiveProductSlugs } from "@/server/catalog";

/** Public pages only; account, cart, checkout and admin are excluded (and noindex). Filtered catalog URLs canonicalize to /products. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const slugs = await getActiveProductSlugs();
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/products`, changeFrequency: "daily", priority: 0.9 },
    ...slugs.map((s) => ({ url: `${base}/products/${s}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    { url: `${base}/help`, changeFrequency: "monthly", priority: 0.4 },
    ...Object.keys(LEGAL_DOCS).map((s) => ({ url: `${base}/legal/${s}`, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
