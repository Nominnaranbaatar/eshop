import "server-only";
import { createNeonAuth } from "@neon/auth/next/server";
import { envSubset } from "@/lib/env";

type NeonAuth = ReturnType<typeof createNeonAuth>;

let instance: NeonAuth | undefined;

/** Lazily created so importing never needs env at build time. */
export function auth(): NeonAuth {
  if (!instance) {
    const e = envSubset(["NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET"]);
    instance = createNeonAuth({
      baseUrl: e.NEON_AUTH_BASE_URL,
      cookies: { secret: e.NEON_AUTH_COOKIE_SECRET },
    });
  }
  return instance;
}
