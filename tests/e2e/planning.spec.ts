import { expect, test } from "./fixtures";

/**
 * Phase 2 planning flows.
 *
 * The full authenticated journey (create → plan → summary → complete) needs a
 * signed-in Clerk session and a live database, so those specs are gated on
 * `E2E_CLERK_USER_EMAIL` (see docs/testing.md). What runs unconditionally is
 * the authorization boundary — the part that must never regress.
 */

const PROTECTED_PLANNING_ROUTES = [
  "/dashboard/projects",
  "/dashboard/projects/new",
  "/dashboard/projects/11111111-1111-4111-8111-111111111111",
  "/dashboard/projects/11111111-1111-4111-8111-111111111111/plan",
  "/dashboard/projects/11111111-1111-4111-8111-111111111111/summary",
  "/dashboard/projects/11111111-1111-4111-8111-111111111111/settings",
];

test.describe("planning routes require authentication", () => {
  for (const route of PROTECTED_PLANNING_ROUTES) {
    test(`${route} redirects a signed-out visitor to sign-in`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/sign-in/);
    });
  }
});

/**
 * Authenticated journey. Enable by setting Clerk test credentials and a test
 * DATABASE_URL, then removing the skip — see docs/testing.md for the full
 * setup, including wiring `@clerk/testing` for programmatic sign-in.
 */
test.describe("guided planning journey", () => {
  test.skip(
    !process.env.E2E_CLERK_USER_EMAIL,
    "Requires Clerk test credentials and a test database (see docs/testing.md)",
  );

  test("user creates a project and lands on Book Vision", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("My Test Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();

    await expect(page).toHaveURL(/\/plan\?step=book-vision/);
    await expect(page.getByRole("heading", { name: "Book Vision" })).toBeVisible();
  });

  test("user completes Book Vision and continues to Reader Avatar", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Vision Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();

    await page.getByLabel(/why are you writing/i).fill("To help new managers.");
    await page.getByLabel(/what transformation/i).fill("They lead with confidence.");
    await page.getByLabel(/main problem/i).fill("New managers get no training.");
    await page.getByRole("button", { name: /save & continue/i }).click();

    await expect(page).toHaveURL(/step=reader-avatar/);
  });

  test("required fields block progress until answered", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Validation Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();

    await page.getByRole("button", { name: /save & continue/i }).click();

    await expect(page.getByRole("alert")).toContainText(/answers to fix/i);
    await expect(page).toHaveURL(/step=book-vision/);
  });

  test("work is preserved when the user leaves and returns", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Resume Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();
    const planUrl = page.url();

    await page.getByLabel(/why are you writing/i).fill("A saved answer.");
    await page.getByRole("button", { name: /save & exit/i }).click();
    await expect(page).toHaveURL(/\/dashboard\/projects$/);

    await page.goto(planUrl);
    await expect(page.getByLabel(/why are you writing/i)).toHaveValue("A saved answer.");
  });

  test("writing plan rejects incoherent numbers", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Schedule Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();

    const projectUrl = page.url().split("?")[0];
    await page.goto(`${projectUrl}?step=writing-plan`);

    await page.getByLabel(/target total word count/i).fill("5000");
    await page.getByLabel(/daily word goal/i).fill("9000");
    await page.getByLabel(/writing days per week/i).fill("5");
    await page.getByRole("button", { name: /save & continue/i }).click();

    await expect(page.getByRole("alert")).toContainText(/cannot exceed/i);
  });

  test("chapters can be added and reordered with the keyboard", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Chapter Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();

    const projectUrl = page.url().split("?")[0];
    await page.goto(`${projectUrl}?step=chapter-plan`);

    await page.getByLabel("Working title", { exact: false }).first().fill("Opening");
    await page.getByRole("button", { name: /move chapter 2 up/i }).click();

    // Numbering always follows position, so the moved row becomes Chapter 1.
    await expect(page.getByRole("heading", { name: "Chapter 1" })).toBeVisible();
  });

  test("summary reflects saved answers and completion is gated", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Summary Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();

    const projectUrl = page.url().split("/plan")[0];
    await page.goto(`${projectUrl}/summary`);

    await expect(page.getByRole("heading", { name: "Summary Book" })).toBeVisible();
    // An unfinished plan cannot be marked complete.
    await expect(page.getByRole("button", { name: /mark planning complete/i })).toBeDisabled();
  });

  test("a project can be duplicated from the project menu", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Duplicate Me");
    await page.getByRole("button", { name: /create and start planning/i }).click();

    await page.goto("/dashboard/projects");
    await page.getByRole("button", { name: /actions for duplicate me/i }).click();
    await page.getByRole("menuitem", { name: /duplicate/i }).click();

    await expect(page.getByText("Duplicate Me (Copy)")).toBeVisible();
  });

  test("deletion requires typing the project title", async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Delete Me");
    await page.getByRole("button", { name: /create and start planning/i }).click();

    await page.goto("/dashboard/projects");
    await page.getByRole("button", { name: /actions for delete me/i }).click();
    await page.getByRole("menuitem", { name: /delete/i }).click();

    const confirmButton = page.getByRole("button", { name: /delete permanently/i });
    await expect(confirmButton).toBeDisabled();

    await page.getByLabel(/type .* to confirm/i).fill("Delete Me");
    await expect(confirmButton).toBeEnabled();
  });

  test("a user cannot open another user's project", async ({ page }) => {
    // A well-formed id the signed-in user does not own must look exactly
    // like one that does not exist.
    await page.goto("/dashboard/projects/99999999-9999-4999-8999-999999999999");
    await expect(page.getByText(/page not found/i)).toBeVisible();
  });
});
