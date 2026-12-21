import { z } from "zod";
import { isProductionDeploy } from "../deploy-env";

/**
 * Pure schema (no `server-only`) so instrumentation.ts and tests can import it.
 * App code must import from "@/lib/env" instead. Never log values from here.
 */
const optionalSecret = z.string().min(1).optional();

export const serverEnvBase = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
    /** Explicit deployment override (any host): production | preview | development. */
    APP_ENV: z.enum(["production", "preview", "development"]).optional(),

    NEXT_PUBLIC_APP_URL: z.url(),
    DATABASE_URL: z.url(),
    DATABASE_URL_UNPOOLED: z.url(),

    NEON_AUTH_BASE_URL: z.url(),
    NEON_AUTH_COOKIE_SECRET: z.string().min(32),

    NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT: z.url(),
    NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: z.string().min(1),
    IMAGEKIT_PRIVATE_KEY: z.string().min(1),

    VERIFY_MN_MODE: z.enum(["live", "mock"]).default("mock"),
    VERIFY_MN_API_KEY: optionalSecret,
    VERIFY_MN_CALLBACK_SECRET: optionalSecret,
    VERIFY_MN_CALLBACK_SECRET_PREVIOUS: optionalSecret,
    EBARIMT_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),

    CRON_SECRET: z.string().min(16),

    OPENAI_API_KEY: z.string().min(1),

    NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY: z.string().min(1),
    FINGERPRINT_SECRET_API_KEY: z.string().min(1),
    // Fingerprint JS agent v4 regions (docs: "us" | "eu" | "ap"); must match the workspace region.
    NEXT_PUBLIC_FINGERPRINT_REGION: z.enum(["us", "eu", "ap"]),
    FINGERPRINT_RULESET_ID: optionalSecret,

    RESEND_API_KEY: z.string().min(1),
    EMAIL_FROM: z.string().min(3),
    ADMIN_ALERT_EMAIL: z.email(),

    SHOW_SAMPLE_CONTENT: z
      .enum(["true", "false"])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === "true")),
  });

/** `KEY=` in .env files means "not set", not "set to empty". */
function withoutEmpty(source: Record<string, string | undefined>) {
  return Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ""));
}

type BaseEnv = z.infer<typeof serverEnvBase>;
export type ServerEnvKey = keyof BaseEnv;

/** Validates only the keys one module needs (so e.g. auth works before OpenAI is configured). */
export function parseEnvSubset<K extends ServerEnvKey>(
  source: Record<string, string | undefined>,
  keys: readonly K[],
): Pick<BaseEnv, K> {
  const mask = Object.fromEntries(keys.map((k) => [k, true])) as never;
  const result = serverEnvBase.pick(mask).safeParse(withoutEmpty(source));
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n  - ${issues.join("\n  - ")}`);
  }
  return result.data as unknown as Pick<BaseEnv, K>;
}

export const serverEnvSchema = serverEnvBase.superRefine((env, ctx) => {
    const isProd = isProductionDeploy({ APP_ENV: env.APP_ENV, VERCEL_ENV: env.VERCEL_ENV });
    if (isProd && env.VERIFY_MN_MODE === "mock") {
      ctx.addIssue({ code: "custom", path: ["VERIFY_MN_MODE"], message: "mock mode is not allowed in production" });
    }
    if (env.VERIFY_MN_MODE === "live") {
      for (const key of ["VERIFY_MN_API_KEY", "VERIFY_MN_CALLBACK_SECRET"] as const) {
        if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "required when VERIFY_MN_MODE=live" });
      }
    }
    if (isProd && !env.NEXT_PUBLIC_APP_URL.startsWith("https://")) {
      ctx.addIssue({ code: "custom", path: ["NEXT_PUBLIC_APP_URL"], message: "must be https in production" });
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Parses an env object; throws listing only key names (never values). */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(withoutEmpty(source));
  if (!result.success) {
    const keys = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n  - ${keys.join("\n  - ")}`);
  }
  return result.data;
}
