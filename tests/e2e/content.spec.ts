import { expect, test } from "@playwright/test";

test("footer links reach help and every legal page", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator("footer");
  for (const [label, heading] of [
    ["Тусламж", "Тусламж"],
    ["Буцаалт ба солилт", "Буцаалт ба солилт"],
    ["Нууцлалын бодлого", "Нууцлалын бодлого"],
    ["Үйлчилгээний нөхцөл", "Үйлчилгээний нөхцөл"],
  ]) {
    await footer.getByRole("link", { name: label, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await page.goBack();
  }
});

test("unknown URL shows the 404 page with shop navigation", async ({ page }) => {
  const res = await page.goto("/definitely-not-here");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Энэ өрөө хоосон байна" })).toBeVisible();
  await page.getByRole("link", { name: "Бүх бараа" }).last().click();
  await expect(page).toHaveURL(/\/products$/);
});

test("help FAQ opens", async ({ page }) => {
  await page.goto("/help");
  await page.getByText("Барааг буцааж болох уу?").click();
  await expect(page.getByText(/хоногийн дотор хэрэглээгүй барааг буцаана/)).toBeVisible();
});

test("robots, sitemap and share image are served; product page has JSON-LD", async ({ request, page }) => {
  expect((await request.get("/robots.txt")).ok()).toBe(true);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/products/");
  expect(sitemap).not.toContain("/account");
  const og = await request.get("/opengraph-image");
  expect(og.headers()["content-type"]).toContain("image/png");

  await page.goto("/products");
  await page.locator('a[href^="/products/"]').first().click();
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
  expect(ld["@type"]).toBe("Product");
  expect(ld.offers.priceCurrency).toBe("MNT");
});
