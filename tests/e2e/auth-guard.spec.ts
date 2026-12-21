import { expect, test } from "@playwright/test";

/**
 * Phase 2 acceptance: unauthorized users can't reach admin or other people's orders.
 * The signed-in suite creates a throwaway @example.com user through the real sign-up form.
 */

test.describe("signed out", () => {
  for (const path of ["/account", "/admin", "/account/orders/1001", "/checkout/pay/1001", "/wishlist"]) {
    test(`${path} redirects to sign-in with ?next=`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL((url) => url.pathname === "/auth/sign-in" && url.searchParams.get("next") === path);
      await expect(page.getByRole("heading", { name: "Тавтай морил" })).toBeVisible();
    });
  }

  test("public pages are not redirected", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL("/");
  });

  test("open redirect in ?next= is neutralised", async ({ page }) => {
    await page.goto("/auth/sign-in?next=//evil.example.com");
    const href = await page.getByRole("link", { name: "Бүртгүүлэх" }).getAttribute("href");
    expect(href).toBe("/auth/sign-up?next=%2Faccount");
  });
});

test.describe("signed in as a regular user", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(({ browserName }) => browserName !== "chromium");

  const email = `e2e-${Date.now()}@example.com`;
  const password = "e2e-Password-123";

  test("sign up, then admin and foreign orders are 404", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one account is enough");

    await page.goto("/auth/sign-up?next=/account");
    await page.getByLabel("Нэр").fill("E2E Тест");
    await page.getByLabel("Имэйл").fill(email);
    await page.getByLabel("Нууц үг").fill(password);
    await page.getByRole("button", { name: "Бүртгүүлэх" }).click();

    await expect(page).toHaveURL("/account");
    await expect(page.getByText(email, { exact: true })).toBeVisible();

    // Not an admin → not-found UI (admin area existence is not revealed).
    // With Partial Prerendering the static shell streams first, so the HTTP status stays 200;
    // assert on content: the 404 view renders and no admin content leaks.
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Энэ өрөө хоосон байна" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Удирдлага" })).toHaveCount(0);
    await expect(page.getByText(email)).toHaveCount(0);

    // Seed order 1001 belongs to nobody → same 404 as a missing order
    await page.goto("/account/orders/1001");
    await expect(page.getByRole("heading", { name: "Захиалга олдсонгүй" })).toBeVisible();
    await page.goto("/account/orders/999999");
    await expect(page.getByRole("heading", { name: "Захиалга олдсонгүй" })).toBeVisible();
  });
});
