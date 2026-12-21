import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth/sign-in-form";
import { mn } from "@/lib/i18n/mn";

export const metadata: Metadata = { title: mn.auth.signIn.submit, robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
