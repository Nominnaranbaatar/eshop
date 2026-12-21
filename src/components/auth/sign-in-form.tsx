"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { mergeGuestCartAction } from "@/server/actions/cart";
import { authErrorMessage } from "@/lib/auth/errors";
import { safeNext } from "@/lib/auth/safe-next";
import { mn } from "@/lib/i18n/mn";
import { Field, FormError, GoogleButton, OrDivider } from "./auth-fields";

export function SignInForm() {
  const next = safeNext(useSearchParams().get("next"), "/account");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const t = mn.auth;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      await authClient.signIn.email({
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
      });
      // Refresh so server components re-render with the fresh session cookie.
      // Move any guest cart into the account (best effort; cart page re-checks too).
      await mergeGuestCartAction().catch(() => undefined);
      router.replace(next);
      router.refresh();
    } catch (e) {
      setError(authErrorMessage(e));
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl">{t.signIn.title}</h1>
        <p className="text-sm text-muted-foreground">{t.signIn.subtitle}</p>
      </header>
      <GoogleButton next={next} />
      <OrDivider />
      <form onSubmit={onSubmit} className="space-y-4" noValidate={false}>
        <Field id="email" label={t.email} type="email" autoComplete="email" required />
        <Field id="password" label={t.password} type="password" autoComplete="current-password" minLength={8} required />
        <div className="text-right">
          <Link href="/auth/forgot-password" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            {t.signIn.forgot}
          </Link>
        </div>
        <FormError message={error} />
        <Button type="submit" className="h-10 w-full rounded-full" disabled={pending}>
          {t.signIn.submit}
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        {t.signIn.noAccount}{" "}
        <Link
          href={`/auth/sign-up?next=${encodeURIComponent(next)}`}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          {t.signIn.toSignUp}
        </Link>
      </p>
    </div>
  );
}
