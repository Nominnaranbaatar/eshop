import "server-only";
import { appUrl, qpay } from "@/server/verifymn";
import type { PaymentDeps } from "./payments";

export function paymentDeps(): PaymentDeps {
  return { gw: qpay(), appUrl: appUrl() };
}
