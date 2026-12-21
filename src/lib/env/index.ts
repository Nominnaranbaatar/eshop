import "server-only";
import { parseEnvSubset, parseServerEnv, type ServerEnv, type ServerEnvKey } from "./schema";
import { isProductionDeploy } from "@/lib/deploy-env";

export type { ServerEnv };

let cached: ServerEnv | undefined;

/** Full validated server env. Throws (listing key names only) on first access if invalid. */
export function env(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}

/** Validate only the keys a module needs. */
export function envSubset<K extends ServerEnvKey>(keys: readonly K[]) {
  return parseEnvSubset(process.env, keys);
}

/** Sample/fabricated marketing content: on by default outside production. */
export function showSampleContent(): boolean {
  const e = envSubset(["SHOW_SAMPLE_CONTENT"]);
  return e.SHOW_SAMPLE_CONTENT ?? !isProductionDeploy();
}
