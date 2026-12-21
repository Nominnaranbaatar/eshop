"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";
import { authErrorMessage } from "@/lib/auth/errors";
import { mn } from "@/lib/i18n/mn";
import { Field, FormError } from "./auth-fields";

/** Email OTP password reset: (1) send code, (2) code + new password. */
export function ForgotPasswordForm() {
  const t = mn.auth;
  const router = useRouter();
  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function sendCode(address: string) {
    setPending(true);
    setError(null);
    try {
      await authClient.emailOtp.sendVerificationOtp({ email: address, type: "forget-password" });
      setEmail(address);
      setStep("reset");
      toast.success(t.forgot.codeSent);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setPending(false);
    }
  }

  async function reset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    if (password.length < 8) return setError(t.errors.passwordShort);
    if (otp.length !== 6) return setError(t.errors.invalidOtp);
    setPending(true);
    setError(null);
    try {
      await authClient.emailOtp.resetPassword({ email, otp, password });
      toast.success(t.forgot.done);
      router.push("/auth/sign-in");
    } catch (e) {
      setError(authErrorMessage(e));
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl">{t.forgot.title}</h1>
        <p className="text-sm text-muted-foreground">{t.forgot.subtitle}</p>
      </header>

      {step === "email" ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode(String(new FormData(e.currentTarget).get("email")).trim());
          }}
        >
          <Field id="email" label={t.email} type="email" autoComplete="email" required />
          <FormError message={error} />
          <Button type="submit" className="h-10 w-full rounded-full" disabled={pending}>
            {t.forgot.sendCode}
          </Button>
        </form>
      ) : (
        <form className="space-y-4" onSubmit={reset}>
          <div className="space-y-1.5">
            <Label htmlFor="otp">{t.forgot.code}</Label>
            <InputOTP id="otp" maxLength={6} value={otp} onChange={setOtp} inputMode="numeric" autoComplete="one-time-code">
              <InputOTPGroup>
                {Array.from({ length: 6 }, (_, i) => (
                  <InputOTPSlot key={i} index={i} />
                ))}
              </InputOTPGroup>
            </InputOTP>
            <p className="text-xs text-muted-foreground">{email}</p>
          </div>
          <Field
            id="password"
            label={t.newPassword}
            type="password"
            autoComplete="new-password"
            minLength={8}
            hint={t.passwordHint}
            required
          />
          <FormError message={error} />
          <Button type="submit" className="h-10 w-full rounded-full" disabled={pending}>
            {t.forgot.submit}
          </Button>
          <button
            type="button"
            className="w-full text-sm text-muted-foreground underline-offset-4 hover:underline"
            disabled={pending}
            onClick={() => void sendCode(email)}
          >
            {t.forgot.resend}
          </button>
        </form>
      )}

      <p className="text-center text-sm">
        <Link href="/auth/sign-in" className="text-muted-foreground underline-offset-4 hover:underline">
          {t.forgot.back}
        </Link>
      </p>
    </div>
  );
}
