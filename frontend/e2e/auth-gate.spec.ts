import { expect, test } from "@playwright/test";

test.describe("auth gates", () => {
  test("landing shows brand", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(/Akasavani/i).first()).toBeVisible();
  });

  test("login page loads", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /login/i })).toBeVisible();
    await expect(page.getByText(/email and password/i)).toBeVisible();
  });

  test("unauthenticated /app redirects away", async ({ page }) => {
    await page.goto("/app");
    await expect(page).not.toHaveURL(/\/app(\/|$)/);
  });
});