import { describe, expect, it } from "vitest";
import { isLoginRedirect, isProtectedPath } from "./proxy-rules";

describe("isProtectedPath", () => {
  it.each(["/account", "/account/orders/1001", "/wishlist", "/checkout", "/checkout/pay/5", "/admin", "/admin/orders"])(
    "protects %s",
    (p) => expect(isProtectedPath(p)).toBe(true),
  );
  it.each(["/", "/products", "/cart", "/administrator", "/accounts", "/auth/sign-in", "/api/chat"])(
    "does not protect %s",
    (p) => expect(isProtectedPath(p)).toBe(false),
  );
});

describe("isLoginRedirect", () => {
  const origin = "https://shop.test";
  it("detects same-origin sign-in redirects", () => {
    expect(isLoginRedirect(307, "/auth/sign-in?x=1", origin)).toBe(true);
    expect(isLoginRedirect(302, "https://shop.test/auth/sign-in", origin)).toBe(true);
  });
  it("ignores other responses", () => {
    expect(isLoginRedirect(200, "/auth/sign-in", origin)).toBe(false);
    expect(isLoginRedirect(307, "/account", origin)).toBe(false);
    expect(isLoginRedirect(307, "https://evil.test/auth/sign-in", origin)).toBe(false);
    expect(isLoginRedirect(307, null, origin)).toBe(false);
  });
});
