/** Absolute site origin for metadata, sitemap and JSON-LD (public value, safe on the client). */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** JSON for a <script type="application/ld+json"> tag; `<` escaped so data can never close the tag. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
