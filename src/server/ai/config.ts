import "server-only";
import { envSubset } from "@/lib/env";
import { appUrl } from "@/server/verifymn";
import type { FingerprintConfig } from "./fingerprint";
import { isProductionDeploy } from "@/lib/deploy-env";

/**
 * Without keys, development uses a labelled mock model and a local visitor id. Production
 * never falls back: missing keys make the chat answer 503 instead of running unguarded.
 */
const isProduction = () => isProductionDeploy();

export class AiNotConfigured extends Error {}

export function openAiKey(): string | null {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (key) return key;
  if (isProduction()) throw new AiNotConfigured("OPENAI_API_KEY");
  return null;
}

export function fingerprintConfig(): FingerprintConfig | null {
  const secret = process.env.FINGERPRINT_SECRET_API_KEY?.trim();
  const publicKey = process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY?.trim();
  if (!secret || !publicKey) {
    if (isProduction()) throw new AiNotConfigured("FINGERPRINT");
    return null;
  }
  const e = envSubset(["NEXT_PUBLIC_FINGERPRINT_REGION", "FINGERPRINT_RULESET_ID"]);
  return { secret, region: e.NEXT_PUBLIC_FINGERPRINT_REGION, rulesetId: e.FINGERPRINT_RULESET_ID, appOrigin: new URL(appUrl()).origin };
}

/** Dev-only stand-in for a Fingerprint event id: a per-browser id kept in localStorage. */
export const DEV_VISITOR_RE = /^dev-[0-9a-f-]{36}$/;
