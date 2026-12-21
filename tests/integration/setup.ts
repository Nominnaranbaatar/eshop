import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

if (process.env.VERCEL_ENV === "production" || process.env.APP_ENV === "production" || process.env.SEED_TARGET === "production") {
  throw new Error("Integration tests must never run against production.");
}
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set (.env.local).");
}

// Never send real email from tests: without a key the transport only logs (see src/server/email/send.ts).
delete process.env.RESEND_API_KEY;
