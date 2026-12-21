/**
 * Checks which Neon Auth endpoints are enabled on this branch.
 * Uses probe@example.com (reserved, undeliverable) — no real email is sent to anyone.
 * Prints only status codes / error codes, never URLs or secrets.
 */
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function probe(label: string, path: string, body: unknown) {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new Error("NEON_AUTH_BASE_URL is not set");
  const res = await fetch(`${base.replace(/\/$/, "")}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000" },
    body: JSON.stringify(body),
  });
  let code = "";
  try {
    const json = (await res.json()) as { code?: string; error?: { code?: string } };
    code = json?.code ?? json?.error?.code ?? "";
  } catch {
    /* non-JSON */
  }
  console.log(`${label.padEnd(28)} HTTP ${res.status}${code ? ` (${code})` : ""}`);
}

async function main() {
  await probe("email OTP (forget-password)", "email-otp/send-verification-otp", {
    email: "probe@example.com",
    type: "forget-password",
  });
  await probe("google social sign-in", "sign-in/social", {
    provider: "google",
    callbackURL: "http://localhost:3000/auth/callback",
  });
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
