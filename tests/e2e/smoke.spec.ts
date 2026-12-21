import { expect, test } from "@playwright/test";

test("home renders with Mongolian lang and espresso footer", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "mn");
  await expect(page.locator("footer.dark")).toBeVisible();
});

test("unknown route shows the 404 page", async ({ page }) => {
  const res = await page.goto("/no-such-room");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Энэ өрөө хоосон байна" })).toBeVisible();
});
