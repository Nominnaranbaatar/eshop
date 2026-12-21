import { NextResponse, type NextRequest } from "next/server";
import { createNeonAuth } from "@neon/auth/next/server";
import { parseEnvSubset } from "@/lib/env/schema";
import { signInUrl } from "@/lib/auth/safe-next";
import { isLoginRedirect, isProtectedPath } from "@/lib/auth/proxy-rules";

/**
 * UX only — NOT authorization. Redirects signed-out users away from protected areas
 * (adding ?next=) and completes the Google OAuth session exchange.
 * Every page / action / route handler re-checks with requireUser() / requireAdmin().
 */

let middleware: ((req: NextRequest) => Promise<NextResponse>) | undefined;

function neonMiddleware() {
  if (!middleware) {
    const e = parseEnvSubset(process.env, ["NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET"]);
    middleware = createNeonAuth({
      baseUrl: e.NEON_AUTH_BASE_URL,
      cookies: { secret: e.NEON_AUTH_COOKIE_SECRET },
    }).middleware({ loginUrl: "/auth/sign-in" });
  }
  return middleware;
}

export async function proxy(request: NextRequest) {
  const { pathname, search, origin } = request.nextUrl;
  const response = await neonMiddleware()(request);

  if (!isLoginRedirect(response.status, response.headers.get("location"), origin)) return response;

  // A public page that merely carried a stale OAuth verifier: let it render.
  if (!isProtectedPath(pathname)) return NextResponse.next();

  const redirect = NextResponse.redirect(new URL(signInUrl(`${pathname}${search}`), request.url));
  for (const cookie of response.headers.getSetCookie()) redirect.headers.append("set-cookie", cookie);
  return redirect;
}

export const config = {
  matcher: [
    "/account/:path*",
    "/wishlist",
    "/checkout/:path*",
    "/admin/:path*",
    "/auth/callback",
    // Google OAuth lands with a one-time verifier that must be exchanged for a session cookie.
    {
      source: "/((?!api|_next/static|_next/image|placeholder|icon.svg|favicon.ico).*)",
      has: [{ type: "query", key: "neon_auth_session_verifier" }],
    },
  ],
};
