/**
 * Returns a same-site path for post-login redirects, or the fallback.
 * Accepts only "/path?query#hash". Rejects absolute URLs, protocol-relative "//x",
 * backslash tricks "/\x", control characters and auth pages (to avoid loops).
 */
export function safeNext(raw: string | null | undefined, fallback = "/"): string {
  if (!raw || typeof raw !== "string" || raw.length > 512) return fallback;
  let value = raw.trim();
  try {
    // Decode once so "%2F%2Fevil.com" cannot sneak past the checks.
    const decoded = decodeURIComponent(value);
    if (decoded.startsWith("//") || decoded.startsWith("/\\")) return fallback;
    value = value.startsWith("%") ? decoded : value;
  } catch {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, "https://maison.invalid");
    if (url.origin !== "https://maison.invalid") return fallback;
    if (url.pathname.startsWith("/auth/") || url.pathname.startsWith("/api/")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/** Builds "/auth/sign-in?next=<path>" for a protected path. */
export function signInUrl(nextPath: string): string {
  const next = safeNext(nextPath, "");
  return next ? `/auth/sign-in?next=${encodeURIComponent(next)}` : "/auth/sign-in";
}
