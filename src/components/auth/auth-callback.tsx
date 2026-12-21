"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { safeNext } from "@/lib/auth/safe-next";
import { mergeGuestCartAction } from "@/server/actions/cart";
import { mn } from "@/lib/i18n/mn";

/** Google OAuth return point. proxy.ts already exchanged the verifier for a session cookie. */
export function AuthCallback() {
  const next = safeNext(useSearchParams().get("next"), "/account");
  useEffect(() => {
    // Merge the guest cart first (best effort), then leave.
    mergeGuestCartAction()
      .catch(() => undefined)
      .finally(() => window.location.replace(next));
  }, [next]);
  return <p className="text-center text-sm text-muted-foreground">{mn.auth.callback}</p>;
}
