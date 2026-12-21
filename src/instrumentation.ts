/**
 * Validates env once when a server instance boots.
 * Deployed (Vercel preview/production): invalid env → throw, the instance refuses to serve.
 * Local (dev or `next start`): warn with key names only, so early phases and e2e run
 * before every service is configured. Each module still validates on first use via env().
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { parseServerEnv } = await import("./lib/env/schema");
  try {
    parseServerEnv(process.env);
  } catch (error) {
    if (process.env.VERCEL_ENV) throw error;
    console.warn(`[env] ${(error as Error).message}`);
  }
}
