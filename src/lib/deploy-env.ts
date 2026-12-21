/**
 * Which deployment this server is: production, preview, or neither (local dev, tests, scripts).
 * Platform-neutral so production guards (no mock payments, robots, sample content, strict env)
 * hold on Vercel and on Netlify alike.
 *
 * Order: APP_ENV (explicit override) → VERCEL_ENV → value baked in at build time from the host
 * (next.config.ts maps Netlify's build-only CONTEXT into DEPLOY_ENV_BUILD, because CONTEXT is not
 * guaranteed to exist inside functions at runtime).
 */
export type DeployEnv = "production" | "preview";

/** Netlify CONTEXT → DeployEnv. Local `netlify dev` ("dev") counts as no deployment. */
export function fromNetlifyContext(context: string | undefined): DeployEnv | undefined {
  if (context === "production") return "production";
  if (context === "deploy-preview" || context === "branch-deploy") return "preview";
  return undefined;
}

function normalize(value: string | undefined): DeployEnv | undefined {
  if (value === "production") return "production";
  if (value === "preview") return "preview";
  return undefined;
}

export function deployEnv(source: Record<string, string | undefined> = process.env): DeployEnv | undefined {
  return (
    normalize(source.APP_ENV) ??
    normalize(source.VERCEL_ENV) ??
    // Literal access so next.config.ts `env` inlines it into the server bundle.
    normalize(process.env.DEPLOY_ENV_BUILD)
  );
}

export const isProductionDeploy = (source?: Record<string, string | undefined>) => deployEnv(source) === "production";
