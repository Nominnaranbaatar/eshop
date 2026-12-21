import "server-only";
import { envSubset } from "@/lib/env";
import type { EbarimtGateway, QpayGateway } from "@/lib/verifymn/types";
import { liveGateway } from "./live";
import { mockEbarimtGateway, mockGateway } from "./mock";
import { isProductionDeploy } from "@/lib/deploy-env";

/** Dev-only secret for signing mock callbacks; mock mode itself is refused in production. */
const MOCK_CALLBACK_SECRET = "maison-mock-callback-secret-dev-only";

export function verifyMode(): "live" | "mock" {
  return envSubset(["VERIFY_MN_MODE"]).VERIFY_MN_MODE;
}

function assertMockAllowed() {
  if (isProductionDeploy()) throw new Error("VERIFY_MN_MODE=mock is not allowed in production");
}

export function qpay(): QpayGateway {
  if (verifyMode() === "mock") {
    assertMockAllowed();
    return mockGateway;
  }
  const { VERIFY_MN_API_KEY } = envSubset(["VERIFY_MN_API_KEY"]);
  if (!VERIFY_MN_API_KEY) throw new Error("VERIFY_MN_API_KEY is required when VERIFY_MN_MODE=live");
  return liveGateway(VERIFY_MN_API_KEY);
}

export function ebarimtGateway(): EbarimtGateway {
  if (verifyMode() === "mock") {
    assertMockAllowed();
    return mockEbarimtGateway;
  }
  const { VERIFY_MN_API_KEY } = envSubset(["VERIFY_MN_API_KEY"]);
  if (!VERIFY_MN_API_KEY) throw new Error("VERIFY_MN_API_KEY is required when VERIFY_MN_MODE=live");
  return liveGateway(VERIFY_MN_API_KEY);
}

/** eBarimt is issued only when EBARIMT_ENABLED=true (seller registration done, accountant approved). */
export function ebarimtEnabled(): boolean {
  return envSubset(["EBARIMT_ENABLED"]).EBARIMT_ENABLED;
}

/** Secrets accepted on callbacks: current + previous (rotation window). */
export function callbackSecrets(): string[] {
  if (verifyMode() === "mock") {
    assertMockAllowed();
    const e = envSubset(["VERIFY_MN_CALLBACK_SECRET"]);
    return [e.VERIFY_MN_CALLBACK_SECRET ?? MOCK_CALLBACK_SECRET];
  }
  const e = envSubset(["VERIFY_MN_CALLBACK_SECRET", "VERIFY_MN_CALLBACK_SECRET_PREVIOUS"]);
  return [e.VERIFY_MN_CALLBACK_SECRET, e.VERIFY_MN_CALLBACK_SECRET_PREVIOUS].filter((s): s is string => !!s);
}

export function appUrl(): string {
  return envSubset(["NEXT_PUBLIC_APP_URL"]).NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
}
