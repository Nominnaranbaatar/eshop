/**
 * Launch checks that need no network (unit-tested). scripts/preflight.ts adds the database checks.
 * Results name keys only — never print a value from the environment.
 */
import { parseServerEnv } from "@/lib/env/schema";

export type Check = { level: "ok" | "fail" | "warn"; label: string };

export function productionEnvChecks(source: Record<string, string | undefined>): Check[] {
  const env = { ...source, APP_ENV: "production", VERCEL_ENV: "production" };
  const out: Check[] = [];

  try {
    parseServerEnv(env);
    out.push({ level: "ok", label: "Бүх заавал env утга production шаардлага хангаж байна" });
  } catch (e) {
    const lines = (e as Error).message.split("\n").slice(1).map((l) => l.replace(/^\s*-\s*/, ""));
    for (const l of lines) out.push({ level: "fail", label: `env ${l}` });
  }

  const url = source.NEXT_PUBLIC_APP_URL ?? "";
  if (/localhost|127\.0\.0\.1/.test(url)) out.push({ level: "fail", label: "NEXT_PUBLIC_APP_URL: localhost байна (production домэйн оруулна)" });
  if (source.VERIFY_MN_MODE !== "live") out.push({ level: "fail", label: "VERIFY_MN_MODE: live биш" });
  if (source.SHOW_SAMPLE_CONTENT === "true") out.push({ level: "fail", label: "SHOW_SAMPLE_CONTENT=true: жишээ контент production дээр харагдана" });
  if (source.EBARIMT_ENABLED !== "true") {
    out.push({ level: "warn", label: "EBARIMT_ENABLED=false: И-баримт олгохгүй (борлуулагчийн эрх батлагдсаны дараа асаана)" });
  }
  const from = source.EMAIL_FROM ?? "";
  if (/resend\.dev|example\.(com|mn)/i.test(from)) out.push({ level: "fail", label: "EMAIL_FROM: туршилтын домэйн байна" });
  return out;
}

export function companyChecks(company: Record<string, string | null>): Check[] {
  return Object.entries(company).map(([k, v]) =>
    v && v.trim() ? { level: "ok" as const, label: `COMPANY.${k}` } : { level: "fail" as const, label: `COMPANY.${k} хоосон (src/lib/config.ts)` },
  );
}
