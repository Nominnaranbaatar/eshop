import { mn } from "@/lib/i18n/mn";

/**
 * Maps a Neon Auth / Better Auth client error to a Mongolian message.
 * Branches on `code` / `status`, never on English message text.
 */
export function authErrorMessage(error: unknown): string {
  const e = error as { status?: number; code?: string; error?: { code?: string; status?: number } } | undefined;
  const code = (e?.error?.code ?? e?.code ?? "").toUpperCase();
  const status = e?.error?.status ?? e?.status;
  const m = mn.auth.errors;

  if (status === 429 || code.includes("TOO_MANY")) return m.tooMany;
  if (code.includes("INVALID_EMAIL_OR_PASSWORD") || code.includes("INVALID_PASSWORD") || code === "INVALID_CREDENTIALS")
    return m.invalidCredentials;
  if (code.includes("USER_ALREADY_EXISTS") || code.includes("ALREADY_EXISTS")) return m.userExists;
  if (code.includes("PASSWORD_TOO_SHORT")) return m.passwordShort;
  if (code.includes("INVALID_EMAIL")) return m.invalidEmail;
  if (code.includes("OTP") || code.includes("INVALID_CODE") || code.includes("TOO_MANY_ATTEMPTS")) return m.invalidOtp;
  if (code.includes("EMAIL_NOT_VERIFIED")) return m.emailNotVerified;
  return m.generic;
}
