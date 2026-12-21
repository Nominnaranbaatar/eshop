/** Pure routing rules for proxy.ts (no server-only imports, unit-testable). */

export const SESSION_VERIFIER_PARAM = "neon_auth_session_verifier";

const PROTECTED_PREFIXES = ["/account", "/wishlist", "/checkout", "/admin"] as const;

/** Exact match or slash-delimited subpath: "/admin" and "/admin/x", not "/administrator". */
export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** True when a Neon Auth middleware response is a redirect to the sign-in page. */
export function isLoginRedirect(status: number, location: string | null, origin: string): boolean {
  if (![302, 303, 307, 308].includes(status) || !location) return false;
  try {
    const url = new URL(location, origin);
    return url.origin === origin && url.pathname === "/auth/sign-in";
  } catch {
    return false;
  }
}
