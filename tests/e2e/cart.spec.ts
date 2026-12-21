import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 4 criterion: a guest cart is merged into the account on sign-in.
 * Creates a throwaway @example.com user (no email is ever sent to it).
 */

async function addToCart(page: Page, slug: string) {
  await page.goto(`/products/${slug}`);
  await page.getByRole("button", { name: "Сагсанд нэмэх" }).click();
  await expect(page.getByText("Сагсанд нэмэгдлээ")).toBeVisible();
}

const cartCount = (page: Page) => page.getByTestId("cart-count");

test.describe("guest cart", () => {
  test("add, change quantity, remove", async ({ page }) => {
    await addToCart(page, "speckled-mug-set");
    await expect(cartCount(page)).toHaveText("1");

    await page.goto("/cart");
    await expect(page.getByTestId("cart-line")).toHaveCount(1);
    await expect(page.getByTestId("cart-subtotal")).toHaveText("89,000₮");

    await page.getByRole("button", { name: "Нэгээр нэмэх" }).click();
    await expect(page.getByTestId("cart-subtotal")).toHaveText("178,000₮");
    await expect(cartCount(page)).toHaveText("2");

    await page.getByRole("button", { name: "Хасах", exact: true }).click();
    await expect(page.getByText("Таны сагс хоосон байна")).toBeVisible();
  });

  test("sold-out variant cannot be added", async ({ page }) => {
    await page.goto("/products/merino-crew-sweater");
    await page.getByRole("button", { name: "XL" }).click();
    await expect(page.getByRole("button", { name: "Сагсанд нэмэх" })).toBeDisabled();
  });

  test("compare works without an account", async ({ page }) => {
    await page.goto("/products/dune-stoneware-vase");
    await page.getByRole("button", { name: "Харьцуулалтад нэмэх" }).click();
    await expect(page.getByRole("button", { name: "Харьцуулалтаас хасах" })).toBeVisible();
    await page.goto("/products/terra-vase-trio");
    await page.getByRole("button", { name: "Харьцуулалтад нэмэх" }).click();
    await expect(page.getByRole("button", { name: "Харьцуулалтаас хасах" })).toBeVisible();

    await page.goto("/compare");
    await expect(page.getByRole("columnheader")).toHaveCount(3); // label column + 2 products
    await expect(page.getByRole("rowheader", { name: "Өндөр" })).toBeVisible();
  });

  test("wishlist asks a guest to sign in", async ({ page }) => {
    await page.goto("/products/dune-stoneware-vase");
    await page.getByRole("button", { name: "Хүслийн жагсаалтад нэмэх" }).click();
    await expect(page).toHaveURL(/\/auth\/sign-in\?next=%2Fproducts%2Fdune-stoneware-vase/);
  });
});

test.describe("merge on sign-in", () => {
  test.describe.configure({ mode: "serial" });

  test("guest lines add to the account's cart; signing out hides it", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one account is enough");
    const email = `e2e-cart-${Date.now()}@example.com`;
    const password = "e2e-Password-123";

    // 1. Account with one mug already in its cart.
    await page.goto("/auth/sign-up?next=/account");
    await page.getByLabel("Нэр").fill("E2E Сагс");
    await page.getByLabel("Имэйл").fill(email);
    await page.getByLabel("Нууц үг").fill(password);
    await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
    await expect(page).toHaveURL("/account");
    await addToCart(page, "speckled-mug-set");
    await expect(cartCount(page)).toHaveText("1");

    // Wishlist works once signed in.
    await page.goto("/products/cashmere-rib-beanie");
    await page.getByRole("button", { name: "Хүслийн жагсаалтад нэмэх" }).click();
    await expect(page.getByRole("button", { name: "Хүслийн жагсаалтаас хасах" })).toBeVisible();
    await page.goto("/wishlist");
    await expect(page.getByTestId("wishlist-item")).toHaveCount(1);

    // 2. Sign out → the account's cart is not visible to the guest.
    await page.goto("/account");
    await page.getByRole("button", { name: "Гарах" }).click();
    await expect(page).toHaveURL("/");
    await expect(cartCount(page)).toHaveCount(0);

    // 3. Guest adds the same mug and a beanie.
    await addToCart(page, "speckled-mug-set");
    await addToCart(page, "cashmere-rib-beanie");
    await expect(cartCount(page)).toHaveText("2");

    // 4. Sign in → quantities add up: 2 mugs + 1 beanie = 2×89,000 + 119,000.
    await page.goto("/auth/sign-in?next=/cart");
    await page.getByLabel("Имэйл").fill(email);
    await page.getByLabel("Нууц үг").fill(password);
    await page.getByRole("button", { name: "Нэвтрэх" }).click();
    await expect(page).toHaveURL("/cart");
    await expect(page.getByTestId("cart-line")).toHaveCount(2);
    await expect(page.getByTestId("cart-subtotal")).toHaveText("297,000₮");
    await expect(cartCount(page)).toHaveText("3");
  });
});
