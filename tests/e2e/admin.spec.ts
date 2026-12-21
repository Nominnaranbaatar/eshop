import { expect, test } from "@playwright/test";
import { closeDb, makeAdmin, query } from "./db";

/**
 * Phase 6: admin order handling (fulfillment, refund limits), product editor, CSV.
 * Uses a throwaway @example.com admin and creates `e2e-` draft products (removed afterwards).
 */

const password = "e2e-Password-123";
const productSlug = `e2e-${Date.now()}`;

test.describe("admin", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "creates real orders: one project is enough");
  });
  test.afterAll(async () => {
    await query(`delete from products where slug like 'e2e-%'`);
    await closeDb();
  });

  test("orders: fulfillment, refund within remaining, CSV", async ({ page }) => {
    test.slow(); // long end-to-end flow: ~28 s alone, more under parallel load
    const email = `e2e-admin-${Date.now()}@example.com`;
    await page.goto("/auth/sign-up?next=/account");
    await page.getByLabel("Нэр").fill("E2E Админ");
    await page.getByLabel("Имэйл").fill(email);
    await page.getByLabel("Нууц үг").fill(password);
    await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
    await expect(page).toHaveURL("/account");

    // Not an admin yet → admin is hidden (404 view).
    await page.goto("/admin/orders");
    await expect(page.getByRole("heading", { name: "Захиалга", exact: true })).toHaveCount(0);

    // Buy a mug with mock QPay (89,000 + 7,000 = 96,000).
    await page.goto("/products/speckled-mug-set");
    await page.getByRole("button", { name: "Сагсанд нэмэх" }).click();
    await expect(page.getByText("Сагсанд нэмэгдлээ")).toBeVisible();
    await page.goto("/checkout");
    await page.getByLabel("Овог нэр").fill("Админ Тест");
    await page.getByLabel("Утасны дугаар").fill("88112233");
    await page.getByLabel("Дүүрэг / сум").selectOption("Баянгол");
    await page.getByLabel("Хороо / баг").fill("3-р хороо");
    await page.getByLabel("Дэлгэрэнгүй хаяг").fill("Тест байр 5");
    await page.getByRole("button", { name: "QPay-ээр төлөх" }).click();
    await expect(page).toHaveURL(/\/checkout\/pay\/\d+$/);
    const orderId = page.url().split("/").pop()!;
    await page.getByRole("button", { name: "Тест: төлбөр төлөх (mock)" }).click();
    await expect(page.getByTestId("pay-status")).toHaveAttribute("data-phase", "paid", { timeout: 15_000 });

    await makeAdmin(email);

    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Хянах самбар" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Өдрийн цэвэр борлуулалт" })).toBeVisible();

    await page.goto(`/admin/orders?q=ORD-${orderId}`);
    await expect(page.getByTestId("admin-order-row")).toHaveCount(1);
    await page.getByRole("link", { name: `ORD-${orderId}` }).click();
    await expect(page.getByRole("heading", { name: `ORD-${orderId}` })).toBeVisible();

    // Admin cannot jump to delivered or set paid: only the next step is offered.
    await expect(page.getByRole("button", { name: "“Хүргэгдсэн” болгох" })).toHaveCount(0);
    await page.getByRole("button", { name: "“Бэлтгэж буй” болгох" }).click();
    await expect(page.getByRole("button", { name: "“Илгээсэн” болгох" })).toBeVisible();

    // Refund more than paid → rejected; then a valid partial refund.
    await page.getByRole("button", { name: "Буцаалт бүртгэх" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Энэ товч мөнгө шилжүүлэхгүй")).toBeVisible();
    await dialog.getByLabel("Буцаасан дүн (₮)").fill("96001");
    await dialog.getByLabel("Шалтгаан").fill("хэт их");
    await dialog.getByLabel("Банкны гүйлгээний дугаар").fill(`E2E-${Date.now()}`);
    await dialog.evaluate((d) => d.querySelector("form")!.setAttribute("novalidate", ""));
    await dialog.getByRole("button", { name: "Бүртгэх" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Буцаалтын дүн үлдэгдлээс их байна.");

    await dialog.getByLabel("Буцаасан дүн (₮)").fill("10000");
    await dialog.getByLabel("Шалтгаан").fill("Хэсэгчилсэн буцаалт");
    await dialog.getByRole("button", { name: "Бүртгэх" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("−10,000₮")).toBeVisible();
    // Before delivery the fulfillment stage is kept; the next step is still offered.
    await expect(page.getByRole("button", { name: "“Илгээсэн” болгох" })).toBeVisible();

    // Finance CSV for today includes the sale and the refund.
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ulaanbaatar" });
    const csv = await page.request.get(`/api/admin/finance.csv?from=${today}&to=${today}`);
    expect(csv.status()).toBe(200);
    const body = await csv.text();
    expect(body).toContain(`ORD-${orderId}`);
    expect(body).toContain("-10000");
  });

  test("product editor: create, duplicate slug is explained", async ({ page }) => {
    const email = `e2e-admin2-${Date.now()}@example.com`;
    await page.goto("/auth/sign-up?next=/account");
    await page.getByLabel("Нэр").fill("E2E Админ 2");
    await page.getByLabel("Имэйл").fill(email);
    await page.getByLabel("Нууц үг").fill(password);
    await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
    await expect(page).toHaveURL("/account");
    await makeAdmin(email);

    await page.goto("/admin/products/new");
    await page.getByLabel("Нэр", { exact: true }).fill("E2E бараа");
    await page.getByLabel("Slug (URL)").fill("speckled-mug-set"); // taken
    await page.getByLabel("SKU 1", { exact: true }).fill(`${productSlug}-a`.toUpperCase());
    await page.getByLabel("Үнэ ₮ 1", { exact: true }).fill("50000");
    await page.getByRole("button", { name: "Хадгалах" }).click();
    await expect(page.getByText("Энэ slug өөр бараанд ашиглагдсан.")).toBeVisible();

    await page.getByLabel("Slug (URL)").fill(productSlug);
    await page.getByRole("button", { name: "Хадгалах" }).click();
    await expect(page).toHaveURL(/\/admin\/products\/\d+$/);

    // Duplicate color+size inside one product is explained before saving.
    await page.getByRole("button", { name: "+ Хувилбар нэмэх" }).click();
    await page.getByLabel("SKU 2", { exact: true }).fill(`${productSlug}-b`.toUpperCase());
    await page.getByLabel("Үнэ ₮ 2", { exact: true }).fill("50000");
    await page.getByRole("button", { name: "Хадгалах" }).click();
    await expect(page.getByText("Ижил өнгө + хэмжээтэй хувилбар давхардсан.")).toBeVisible();
  });
});
