import { describe, expect, it } from "vitest";
import { safeNext, signInUrl } from "./safe-next";

describe("safeNext", () => {
  it.each([
    ["/account", "/account"],
    ["/account/orders/1001?tab=x#top", "/account/orders/1001?tab=x#top"],
    ["/checkout/pay/1001", "/checkout/pay/1001"],
  ])("allows internal path %s", (input, out) => {
    expect(safeNext(input)).toBe(out);
  });

  it.each([
    null,
    "",
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "%2F%2Fevil.com",
    "/%2F%2Fevil.com/..",
    "javascript:alert(1)",
    "/foo\nbar",
    "/auth/sign-in",
    "/api/auth/sign-out",
    "a".repeat(600),
  ])("rejects %s", (input) => {
    expect(safeNext(input as string | null)).toBe("/");
  });

  it("builds sign-in URLs", () => {
    expect(signInUrl("/account/orders")).toBe("/auth/sign-in?next=%2Faccount%2Forders");
    expect(signInUrl("//evil.com")).toBe("/auth/sign-in");
  });
});
