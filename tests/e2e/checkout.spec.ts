import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 5: checkout → QPay (mock) → paid, plus customer cancel and callback signature check.
 * Uses throwaway @example.com accounts (nothing is ever sent to them) and VERIFY_MN_MODE=mock.
 */

const password = "e2e-Password-123";

async function signUp(page: Page, tag: string) {
  await page.goto("/auth/sign-up?next=/account");
  await page.getByLabel("Нэр").fill(`E2E ${tag}`);
  await page.getByLabel("Имэйл").fill(`e2e-${tag}-${Date.now()}@example.com`);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
  await expect(page).toHaveURL("/account");
}

async function addMugAndCheckout(page: Page) {
  await page.goto("/products/speckled-mug-set");
  await page.getByRole("button", { name: "Сагсанд нэмэх" }).click();
  await expect(page.getByText("Сагсанд нэмэгдлээ")).toBeVisible();
  await page.goto("/cart");
  await page.getByRole("link", { name: "Захиалга хийх" }).click();
  await expect(page).toHaveURL("/checkout");
}

async function fillAddress(page: Page) {
  await page.getByLabel("Овог нэр").fill("Бат Болд");
  await page.getByLabel("Утасны дугаар").fill("+976 9911 2233");
  await page.getByLabel("Дүүрэг / сум").selectOption("Сүхбаатар");
  await page.getByLabel("Хороо / баг").fill("1-р хороо");
  await page.getByLabel("Дэлгэрэнгүй хаяг").fill("Энхтайваны өргөн чөлөө 1, 2 тоот");
}

test.describe("checkout", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "creates real orders: one project is enough");
  });

  test("validates the form, then pays with mock QPay", async ({ page }) => {
    await signUp(page, "pay");
    await addMugAndCheckout(page);

    // 89,000 + UB standard 7,000.
    await expect(page.getByTestId("checkout-total")).toHaveText("96,000₮");
    await page.getByRole("button", { name: "QPay-ээр төлөх" }).click();
    await expect(page.getByText("Нэрээ оруулна уу.").first()).toBeVisible();

    await fillAddress(page);
    await page.getByLabel("Улаанбаатар — шуурхай (өдөртөө)").check();
    await expect(page.getByTestId("checkout-total")).toHaveText("104,000₮");
    await page.getByLabel("Улаанбаатар — энгийн (1–3 хоног)").check();

    await page.getByRole("button", { name: "QPay-ээр төлөх" }).click();
    await expect(page).toHaveURL(/\/checkout\/pay\/\d+$/);
    const status = page.getByTestId("pay-status");
    await expect(status).toHaveAttribute("data-phase", "waiting");
    await expect(page.getByTestId("pay-amount")).toHaveText("96,000₮");
    await expect(page.getByAltText("QPay QR")).toBeVisible();

    await page.getByRole("button", { name: "Тест: төлбөр төлөх (mock)" }).click();
    await expect(status).toHaveAttribute("data-phase", "paid", { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Төлбөр амжилттай" })).toBeVisible();

    // The purchased line left the cart.
    await page.goto("/cart");
    await expect(page.getByText("Таны сагс хоосон байна")).toBeVisible();
  });

  test("customer can cancel a pending order", async ({ page }) => {
    await signUp(page, "cancel");
    await addMugAndCheckout(page);
    await fillAddress(page);
    await page.getByRole("button", { name: "QPay-ээр төлөх" }).click();
    await expect(page.getByTestId("pay-status")).toHaveAttribute("data-phase", "waiting");

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Захиалга цуцлах" }).click();
    await expect(page.getByTestId("pay-status")).toHaveAttribute("data-phase", "cancelled");
  });
});

test.describe("qpay callback", () => {
  test("rejects unsigned and badly signed requests", async ({ request }) => {
    const url = "/api/verify/qpay/callback?order=1&invoiceId=x&status=PAID&amount=100";
    expect((await request.get(url)).status()).toBe(401);
    const bad = await request.get(url, { headers: { "x-verify-signature": `t=${Math.floor(Date.now() / 1000)},s=${"0".repeat(64)}` } });
    expect(bad.status()).toBe(401);
  });

  test("cron endpoint requires the secret", async ({ request }) => {
    expect((await request.get("/api/cron/reconcile")).status()).toBe(401);
    expect((await request.get("/api/cron/reconcile", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  });
});
