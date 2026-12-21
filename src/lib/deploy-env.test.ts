import { describe, expect, it } from "vitest";
import { deployEnv, fromNetlifyContext, isProductionDeploy } from "./deploy-env";

describe("deployEnv", () => {
  it("maps Netlify build contexts", () => {
    expect(fromNetlifyContext("production")).toBe("production");
    expect(fromNetlifyContext("deploy-preview")).toBe("preview");
    expect(fromNetlifyContext("branch-deploy")).toBe("preview");
    expect(fromNetlifyContext("dev")).toBeUndefined();
    expect(fromNetlifyContext(undefined)).toBeUndefined();
  });

  it("prefers APP_ENV, then VERCEL_ENV", () => {
    expect(deployEnv({ APP_ENV: "production", VERCEL_ENV: "preview" })).toBe("production");
    expect(deployEnv({ VERCEL_ENV: "preview" })).toBe("preview");
    expect(deployEnv({ VERCEL_ENV: "development" })).toBeUndefined();
    expect(deployEnv({})).toBeUndefined();
  });

  it("only production counts as production", () => {
    expect(isProductionDeploy({ APP_ENV: "production" })).toBe(true);
    expect(isProductionDeploy({ APP_ENV: "preview" })).toBe(false);
    expect(isProductionDeploy({})).toBe(false);
  });
});
