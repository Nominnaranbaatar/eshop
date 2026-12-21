import { PLACEHOLDER_SLUG_RE, renderPlaceholderSvg } from "@/lib/placeholder";

/** `/placeholder/<slug>/<n>.svg` — generated artwork standing in for product photos. */
export async function GET(_request: Request, ctx: RouteContext<"/placeholder/[slug]/[file]">) {
  const { slug, file } = await ctx.params;
  const match = /^([1-9]\d?)\.svg$/.exec(file);
  if (!match || slug.length > 80 || !PLACEHOLDER_SLUG_RE.test(slug)) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(renderPlaceholderSvg(slug, Number(match[1])), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=31536000, immutable",
      // Static artwork: no scripts, ever.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
      "x-content-type-options": "nosniff",
    },
  });
}
