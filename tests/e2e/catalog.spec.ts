import { expect, test } from "@playwright/test";

test.describe("catalog", () => {
  test("home shows sections and links into the catalog", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Онцлох бараа" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Цөөн, гэхдээ удаан эдлэх" })).toBeVisible();
    await page.getByRole("link", { name: /Керамик/ }).first().click();
    await expect(page).toHaveURL(/category=ceramics/);
  });

  test("filters live in the URL and survive a reload", async ({ page }) => {
    await page.goto("/products?category=lighting&sort=price-desc");
    await expect(page.getByText("2 бараа")).toBeVisible();
    const names = page.locator("article h3");
    await expect(names).toHaveCount(2);
    const before = await names.allTextContents();

    await page.reload();
    await expect(page.getByRole("link", { name: "Гэрэлтүүлэг", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("combobox")).toHaveValue("price-desc");
    expect(await names.allTextContents()).toEqual(before);
  });

  test("sorting updates the URL", async ({ page }) => {
    await page.goto("/products");
    await page.getByRole("combobox").selectOption("price-asc");
    await expect(page).toHaveURL(/sort=price-asc/);
    await expect(page.locator("article h3").first()).toHaveText("Цэгэн хээтэй аяганы багц");
  });

  test("search tolerates a typo and gifts filter shows three items", async ({ page }) => {
    await page.goto("/products?q=" + encodeURIComponent("чийден"));
    await expect(page.getByText("2 бараа")).toBeVisible();

    await page.goto("/products?maxPrice=150000");
    await expect(page.locator("article")).toHaveCount(3);
  });

  test("pagination keeps filters", async ({ page }) => {
    await page.goto("/products?inStock=1");
    await page.getByRole("link", { name: /Дараах/ }).click();
    await expect(page).toHaveURL(/inStock=1/);
    await expect(page).toHaveURL(/page=2/);
  });

  test("product page: variants, sold-out size, reviews", async ({ page }) => {
    await page.goto("/products/merino-crew-sweater");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Мерино ноосон дугуй захтай цамц");
    await page.getByRole("button", { name: "XL" }).click();
    await expect(page.getByText("Энэ сонголт дууссан")).toBeVisible();
    await page.getByRole("button", { name: "Нүүрсэн саарал" }).click();
    await expect(page.getByText("Өнгө: Нүүрсэн саарал")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Сэтгэгдэл" })).toBeVisible();
  });

  test("unknown product shows the 404 view", async ({ page }) => {
    await page.goto("/products/does-not-exist");
    await expect(page.getByRole("heading", { name: "Энэ өрөө хоосон байна" })).toBeVisible();
  });
});
