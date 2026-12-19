import { expect, test } from "@playwright/test";

test.describe("public smoke", () => {
  test("landing loads brand", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".landing-brand")).toBeVisible();
    await expect(page.locator(".landing-brand")).toContainText(/Akasavani|ఆకాశవాణి|आकाशवाणी/i);
  });

  test("unauthenticated /app redirects away", async ({ page }) => {
    await page.goto("/app/jobs");
    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/next=%2Fapp%2Fjobs|next=\/app\/jobs/);
  });
});
