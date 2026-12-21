import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { mn } from "@/lib/i18n/mn";

export const metadata: Metadata = { title: mn.auth.forgot.title, robots: { index: false } };

export default function Page() {
  return <ForgotPasswordForm />;
}
