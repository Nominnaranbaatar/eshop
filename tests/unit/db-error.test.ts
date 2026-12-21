import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: () => ({}), schema: {} }));
const { describeDbError } = await import("@/server/catalog");

describe("describeDbError", () => {
  it("surfaces a missing table behind Drizzle's wrapper", () => {
    const err = Object.assign(new Error('Failed query: select "slug" from "products"\nparams: active'), {
      cause: Object.assign(new Error('relation "products" does not exist'), { code: "42P01" }),
    });
    const text = describeDbError(err);
    expect(text).toContain('relation "products" does not exist');
    expect(text).toContain("run migrations");
    expect(text).not.toContain("params");
  });

  it("points at DATABASE_URL for connection problems", () => {
    const err = Object.assign(new Error("Failed query: x"), {
      cause: Object.assign(new Error("getaddrinfo ENOTFOUND bad-host"), { code: "ENOTFOUND" }),
    });
    expect(describeDbError(err)).toContain("DATABASE_URL");
  });
});
