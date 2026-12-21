import { describe, expect, it } from "vitest";
import { companyChecks, productionEnvChecks } from "./preflight";

const good: Record<string, string> = {
  NEXT_PUBLIC_APP_URL: "https://maison.vercel.app",
  DATABASE_URL: "postgres://u:p@h/db",
  DATABASE_URL_UNPOOLED: "postgres://u:p@h/db",
  NEON_AUTH_BASE_URL: "https://auth.example.net",
  NEON_AUTH_COOKIE_SECRET: "x".repeat(32),
  NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/x",
  NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: "pk",
  IMAGEKIT_PRIVATE_KEY: "sk",
  VERIFY_MN_MODE: "live",
  VERIFY_MN_API_KEY: "k",
  VERIFY_MN_CALLBACK_SECRET: "s",
  EBARIMT_ENABLED: "true",
  CRON_SECRET: "c".repeat(20),
  OPENAI_API_KEY: "o",
  NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY: "f",
  FINGERPRINT_SECRET_API_KEY: "f",
  NEXT_PUBLIC_FINGERPRINT_REGION: "ap",
  RESEND_API_KEY: "r",
  EMAIL_FROM: "Maison <orders@maison.mn>",
  ADMIN_ALERT_EMAIL: "ops@maison.mn",
};

const fails = (env: Record<string, string | undefined>) => productionEnvChecks(env).filter((c) => c.level === "fail");

describe("preflight", () => {
  it("a complete production env passes", () => {
    expect(fails(good)).toEqual([]);
  });

  it("mock payments, localhost, sample content and test senders fail", () => {
    const labels = fails({ ...good, VERIFY_MN_MODE: "mock", NEXT_PUBLIC_APP_URL: "http://localhost:3000", SHOW_SAMPLE_CONTENT: "true", EMAIL_FROM: "x@resend.dev" }).map((c) => c.label);
    expect(labels.some((l) => l.includes("VERIFY_MN_MODE"))).toBe(true);
    expect(labels.some((l) => l.includes("localhost"))).toBe(true);
    expect(labels.some((l) => l.includes("https"))).toBe(true);
    expect(labels.some((l) => l.includes("SHOW_SAMPLE_CONTENT"))).toBe(true);
    expect(labels.some((l) => l.includes("EMAIL_FROM"))).toBe(true);
  });

  it("missing keys are named, values never printed", () => {
    const out = productionEnvChecks({ ...good, OPENAI_API_KEY: "", CRON_SECRET: "short-secret-xyz" });
    const text = out.map((c) => c.label).join("\n");
    expect(text).toContain("OPENAI_API_KEY");
    expect(text).not.toContain("short-secret-xyz");
  });

  it("eBarimt off is a warning, not a failure", () => {
    const out = productionEnvChecks({ ...good, EBARIMT_ENABLED: "false" });
    expect(out.find((c) => c.label.startsWith("EBARIMT_ENABLED"))?.level).toBe("warn");
    expect(fails({ ...good, EBARIMT_ENABLED: "false" })).toEqual([]);
  });

  it("empty company fields fail", () => {
    expect(companyChecks({ legalName: "Х ХХК", email: null }).map((c) => c.level)).toEqual(["ok", "fail"]);
  });
});
