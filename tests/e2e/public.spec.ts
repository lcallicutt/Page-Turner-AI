import { expect, test } from "./fixtures";

test.describe("public pages", () => {
  test("homepage loads with hero and navigation", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /turn your expertise into a finished ebook/i }),
    ).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  });

  test("main navigation links work", async ({ page }) => {
    await page.goto("/");

    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByText("Features")
      .click();
    await expect(page).toHaveURL(/\/features/);

    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByText("Pricing")
      .click();
    await expect(page).toHaveURL(/\/pricing/);
    await expect(page.getByText("$47")).toBeVisible();

    await page.getByRole("navigation", { name: "Main navigation" }).getByText("FAQ").click();
    await expect(page).toHaveURL(/\/faq/);
  });

  test("privacy and terms pages load", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();

    await page.goto("/terms");
    await expect(page.getByRole("heading", { name: "Terms of Service" })).toBeVisible();
  });
});
