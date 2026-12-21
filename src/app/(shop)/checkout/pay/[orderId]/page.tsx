import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PayPanel } from "@/components/shop/pay-panel";
import { requireUser } from "@/lib/auth/session";
import { formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { getPayView } from "@/server/orders/view";
import { verifyMode } from "@/server/verifymn";
import { isProductionDeploy } from "@/lib/deploy-env";

export const metadata: Metadata = { title: "Төлбөр", robots: { index: false } };

export default function PayPage({ params }: PageProps<"/checkout/pay/[orderId]">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
      <Suspense fallback={<div className="h-[560px] animate-pulse rounded-3xl bg-muted" aria-busy="true" />}>
        <PayContents params={params} />
      </Suspense>
    </main>
  );
}

async function PayContents({ params }: { params: PageProps<"/checkout/pay/[orderId]">["params"] }) {
  const { orderId: raw } = await params;
  const user = await requireUser(`/checkout/pay/${encodeURIComponent(raw)}`);
  if (!/^\d{1,10}$/.test(raw)) notFound();
  const view = await getPayView(user.id, Number(raw));
  if (!view) notFound();

  // Mock pay button: dev/preview only; mock mode itself is refused in production by env validation.
  const mock = verifyMode() === "mock" && !isProductionDeploy();

  return (
    <>
      <h1 className="mb-8 text-3xl tracking-tight sm:text-4xl">{mn.pay.title(formatOrderNumber(view.orderId))}</h1>
      <PayPanel view={view} mock={mock} />
    </>
  );
}
