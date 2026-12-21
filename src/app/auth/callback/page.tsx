import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCallback } from "@/components/auth/auth-callback";
import { mn } from "@/lib/i18n/mn";

export const metadata: Metadata = { title: mn.auth.callback, robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <AuthCallback />
    </Suspense>
  );
}
