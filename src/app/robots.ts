import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo/site";

/** Production: index the shop, keep private areas out. Previews / local: index nothing. */
export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV !== "production") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/account", "/cart", "/checkout", "/wishlist", "/compare", "/auth", "/api/", "/placeholder/"],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
