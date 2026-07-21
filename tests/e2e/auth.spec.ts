import { expect, test } from "./fixtures";

test.describe("authentication", () => {
  test("unauthenticated users are redirected away from the dashboard", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/sign-in/);
  });

  test("nested dashboard routes are also protected", async ({ page }) => {
    await page.goto("/dashboard/resources");
    await expect(page).toHaveURL(/sign-in/);
  });
});

// The authenticated dashboard shell requires real Clerk test credentials
// (via @clerk/testing). Set E2E_CLERK_USER_EMAIL / E2E_CLERK_USER_PASSWORD
// and remove the skip to enable it. See docs/testing.md.
test.describe("authenticated dashboard", () => {
  test.skip(
    !process.env.E2E_CLERK_USER_EMAIL,
    "Requires Clerk test-instance credentials (see docs/testing.md)",
  );

  test("dashboard shell renders after sign-in", async ({ page }) => {
    // Placeholder: sign-in automation with @clerk/testing lands alongside
    // real test credentials.
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
  });
});
