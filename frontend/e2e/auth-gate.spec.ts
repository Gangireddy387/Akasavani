import { expect, test } from "@playwright/test";

test.describe("auth gates", () => {
  test("landing shows brand", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".auth-brand, .landing-brand").first()).toBeVisible();
  });

  test("login page loads", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
    await expect(page.getByText(/email, an email code, or a phone code/i)).toBeVisible();
  });

  test("unauthenticated /app redirects away", async ({ page }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login/);
    await expect(page).not.toHaveURL(/\/app(\/|$)/);
  });
});
