import type { Metadata } from "next";
import { Suspense } from "react";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { mn } from "@/lib/i18n/mn";

export const metadata: Metadata = { title: mn.auth.signUp.submit, robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <SignUpForm />
    </Suspense>
  );
}
