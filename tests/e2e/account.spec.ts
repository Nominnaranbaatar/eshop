import { expect, test, type Page } from "@playwright/test";
import { closeDb, query } from "./db";

/** Phase 7: reviews only after delivery, account page, account deletion. Throwaway @example.com users. */

const password = "e2e-Password-123";

async function signUp(page: Page, name: string, tag: string) {
  const email = `e2e-${tag}-${Date.now()}@example.com`;
  await page.goto("/auth/sign-up?next=/account");
  await page.getByLabel("Нэр").fill(name);
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
  await expect(page).toHaveURL("/account");
  return email;
}

async function checkoutMug(page: Page, pay: boolean) {
  await page.goto("/products/speckled-mug-set");
  await page.getByRole("button", { name: "Сагсанд нэмэх" }).click();
  await expect(page.getByText("Сагсанд нэмэгдлээ")).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Овог нэр").fill("Сэтгэгдэл Тест");
  await page.getByLabel("Утасны дугаар").fill("99001122");
  await page.getByLabel("Дүүрэг / сум").selectOption("Хан-Уул");
  await page.getByLabel("Хороо / баг").fill("11-р хороо");
  await page.getByLabel("Дэлгэрэнгүй хаяг").fill("Тест гудамж 7");
  await page.getByRole("button", { name: "QPay-ээр төлөх" }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/\d+$/);
  const orderId = Number(page.url().split("/").pop());
  if (pay) {
    await page.getByRole("button", { name: "Тест: төлбөр төлөх (mock)" }).click();
    await expect(page.getByTestId("pay-status")).toHaveAttribute("data-phase", "paid", { timeout: 15_000 });
  }
  return orderId;
}

test.describe("account", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "creates real orders: one project is enough");
  });
  test.afterAll(closeDb);

  test("reviews open only after delivery; account shows the order", async ({ page }) => {
    test.slow(); // long end-to-end flow: ~25 s alone, more under parallel load
    await signUp(page, "Сарнай Батболд", "review");
    const orderId = await checkoutMug(page, true);

    // Paid but not delivered: no form.
    await page.goto("/products/speckled-mug-set#reviews");
    await expect(page.getByText("Энэ барааг хүлээн авсан (хүргэгдсэн захиалгатай) худалдан авагч л сэтгэгдэл бичнэ.")).toBeVisible();

    // Delivered (as the admin would mark it).
    await query(`update orders set status = 'delivered' where id = $1`, [orderId]);

    await page.goto("/account");
    await expect(page.getByTestId("account-order")).toHaveCount(1);
    await page.getByRole("link", { name: `ORD-${orderId}` }).click();
    await expect(page.getByTestId("order-status")).toHaveText("Хүргэгдсэн");
    await page.getByRole("link", { name: "Сэтгэгдэл бичих" }).click();

    const form = page.getByRole("form", { name: "Сэтгэгдэл бичих" });
    await form.getByRole("button", { name: "Нийтлэх" }).click();
    await expect(form.getByText("Од сонгоно уу.")).toBeVisible();
    await form.locator("label", { has: page.getByRole("radio", { name: "5 од" }) }).click();
    await expect(form.getByRole("radio", { name: "5 од" })).toBeChecked();
    await form.getByLabel("Сэтгэгдэл").fill("Аяга маш чанартай, өнгө нь гоё.");
    await form.getByRole("button", { name: "Нийтлэх" }).click();
    await expect(page.getByText("Сэтгэгдэл хадгалагдлаа. Баярлалаа!")).toBeVisible();

    await page.reload();
    const mine = page.locator("#reviews li", { hasText: "Аяга маш чанартай, өнгө нь гоё." });
    await expect(mine).toBeVisible();
    await expect(mine.getByText("Сарнай Б.")).toBeVisible();

    // Remove it again so the seed product's rating is unchanged.
    await page.getByRole("form", { name: "Сэтгэгдлээ засах" }).getByRole("button", { name: "Устгах" }).click();
    await expect(page.getByText("Сэтгэгдэл устгагдлаа.")).toBeVisible();
  });

  test("deleting the account signs out, keeps the order anonymously and cancels pending ones", async ({ page }) => {
    const email = await signUp(page, "Устгах Тест", "delete");
    const orderId = await checkoutMug(page, false);

    await page.goto("/account");
    await expect(page.getByRole("link", { name: "Төлбөр үргэлжлүүлэх" })).toBeVisible();
    await page.getByRole("button", { name: "Бүртгэлээ устгах" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Бүрмөсөн устгах" })).toBeDisabled();
    await dialog.getByLabel(/Баталгаажуулахын тулд/).fill(email);
    await dialog.getByRole("button", { name: "Бүрмөсөн устгах" }).click();
    await expect(page).toHaveURL("/");

    await page.goto("/account");
    await expect(page).toHaveURL(/\/auth\/sign-in/);
    await page.getByLabel("Имэйл").fill(email);
    await page.getByLabel("Нууц үг").fill(password);
    await page.getByRole("button", { name: "Нэвтрэх" }).click();
    await expect(page).toHaveURL(/\/auth\/sign-in/); // the account no longer exists

    const [order] = await query<{ user_id: string | null; status: string }>(`select user_id, status from orders where id = $1`, [orderId]);
    expect(order).toEqual({ user_id: null, status: "cancelled" });
  });
});
