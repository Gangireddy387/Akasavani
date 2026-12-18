import { expect, test } from "@playwright/test";

test.describe("public smoke", () => {
  test("landing loads brand", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(/Akasavani/i).first()).toBeVisible();
  });

  test("unauthenticated /app redirects away", async ({ page }) => {
    await page.goto("/app");
    await expect(page).not.toHaveURL(/\/app(\/|$)/);
  });
});
