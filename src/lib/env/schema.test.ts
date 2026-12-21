import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./schema";

const base = {
  NEXT_PUBLIC_APP_URL: "https://maison.example.com",
  DATABASE_URL: "postgres://u:p@h/db",
  DATABASE_URL_UNPOOLED: "postgres://u:p@h/db",
  NEON_AUTH_BASE_URL: "https://auth.example.com",
  NEON_AUTH_COOKIE_SECRET: "x".repeat(32),
  NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/demo",
  NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: "pk",
  IMAGEKIT_PRIVATE_KEY: "sk",
  CRON_SECRET: "c".repeat(16),
  OPENAI_API_KEY: "k",
  NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY: "k",
  FINGERPRINT_SECRET_API_KEY: "k",
  NEXT_PUBLIC_FINGERPRINT_REGION: "ap",
  RESEND_API_KEY: "k",
  EMAIL_FROM: "Maison <hello@example.com>",
  ADMIN_ALERT_EMAIL: "ops@example.com",
};

describe("server env", () => {
  it("defaults to mock payments and eBarimt off", () => {
    const env = parseServerEnv(base);
    expect(env.VERIFY_MN_MODE).toBe("mock");
    expect(env.EBARIMT_ENABLED).toBe(false);
  });

  it("refuses mock mode in Vercel production", () => {
    expect(() => parseServerEnv({ ...base, VERCEL_ENV: "production", VERIFY_MN_MODE: "mock" })).toThrow(
      /VERIFY_MN_MODE/,
    );
  });

  it("requires Verify.MN secrets in live mode", () => {
    expect(() => parseServerEnv({ ...base, VERIFY_MN_MODE: "live" })).toThrow(/VERIFY_MN_API_KEY/);
  });

  it("treats empty values as unset", () => {
    const env = parseServerEnv({ ...base, FINGERPRINT_RULESET_ID: "", VERIFY_MN_MODE: "" });
    expect(env.FINGERPRINT_RULESET_ID).toBeUndefined();
    expect(env.VERIFY_MN_MODE).toBe("mock");
  });

  it("never includes secret values in the error", () => {
    const secret = "vrf_super_secret_value";
    try {
      parseServerEnv({ ...base, VERIFY_MN_MODE: "live", VERIFY_MN_API_KEY: secret, CRON_SECRET: "short" });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain(secret);
      expect((e as Error).message).not.toContain("short");
    }
  });
});
