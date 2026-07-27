import { expect, test } from "./fixtures";

/**
 * Phase 3 AI workflow flows.
 *
 * As with planning.spec.ts, the authorization boundary runs unconditionally
 * and hermetically — no Clerk, no database, no AI provider. The
 * authenticated journeys need a signed-in session plus a database and
 * `AI_PROVIDER=mock`, so they are gated on `E2E_CLERK_USER_EMAIL`
 * (see docs/testing.md).
 */

const PROJECT = "11111111-1111-4111-8111-111111111111";

const PROTECTED_AI_ROUTES = [
  `/dashboard/projects/${PROJECT}/ai-positioning`,
  `/dashboard/projects/${PROJECT}/titles`,
  `/dashboard/projects/${PROJECT}/outline`,
  `/dashboard/projects/${PROJECT}/outline/review`,
  `/dashboard/projects/${PROJECT}/generations`,
  "/dashboard/account/usage",
];

test.describe("AI routes require authentication", () => {
  for (const route of PROTECTED_AI_ROUTES) {
    test(`${route} redirects a signed-out visitor to sign-in`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/sign-in/);
    });
  }
});

test.describe("AI generation endpoints reject unauthenticated calls", () => {
  const GENERATION_ENDPOINTS = [
    `/api/projects/${PROJECT}/ai/positioning`,
    `/api/projects/${PROJECT}/ai/titles`,
    `/api/projects/${PROJECT}/ai/outline`,
    `/api/projects/${PROJECT}/ai/outline/chapter`,
  ];

  for (const endpoint of GENERATION_ENDPOINTS) {
    test(`POST ${endpoint} returns 401 without a session`, async ({ page }) => {
      const response = await page.request.post(endpoint, {
        data: { chapterIndex: 0 },
      });
      expect(response.status()).toBe(401);
    });
  }
});

/**
 * Authenticated AI journey. Requires Clerk test credentials, a test
 * database with migrations applied, and AI_PROVIDER=mock so no real
 * Anthropic calls are made. See docs/testing.md for setup.
 */
test.describe("AI positioning journey", () => {
  test.skip(
    !process.env.E2E_CLERK_USER_EMAIL,
    "Requires Clerk test credentials, a test database, and AI_PROVIDER=mock (see docs/testing.md)",
  );

  let projectId: string;

  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("AI Journey Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();
    await page.waitForURL(/\/plan\?step=book-vision/);
    projectId = page.url().split("/projects/")[1].split("/")[0];
  });

  test("positioning page shows the usage meter and generate button", async ({ page }) => {
    await page.goto(`/dashboard/projects/${projectId}/ai-positioning`);
    await expect(page.getByRole("heading", { name: "AI Positioning" })).toBeVisible();
    await expect(page.getByText(/AI generations left this month/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /generate positioning recommendation/i }),
    ).toBeVisible();
  });

  test("generating produces a recommendation that can be accepted", async ({ page }) => {
    await page.goto(`/dashboard/projects/${projectId}/ai-positioning`);
    await page.getByRole("button", { name: /generate positioning recommendation/i }).click();
    await expect(page.getByText(/Recommendation 1/)).toBeVisible({ timeout: 15000 });

    await page.getByRole("button", { name: /accept this positioning/i }).click();
    await expect(page.getByText("Accepted")).toBeVisible();
    await expect(
      page.getByRole("link", { name: /continue to title generation/i }),
    ).toBeVisible();
  });

  test("regenerating keeps the accepted recommendation", async ({ page }) => {
    await page.goto(`/dashboard/projects/${projectId}/ai-positioning`);
    await page.getByRole("button", { name: /generate positioning recommendation/i }).click();
    await page.getByRole("button", { name: /accept this positioning/i }).click();
    await expect(page.getByText("Accepted")).toBeVisible();

    await page.getByRole("button", { name: /generate another recommendation/i }).click();
    await expect(page.getByText(/Recommendation 2/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Accepted")).toBeVisible();
  });
});

test.describe("title selection journey", () => {
  test.skip(
    !process.env.E2E_CLERK_USER_EMAIL,
    "Requires Clerk test credentials, a test database, and AI_PROVIDER=mock (see docs/testing.md)",
  );

  let projectId: string;

  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Title Journey Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();
    await page.waitForURL(/\/plan\?step=book-vision/);
    projectId = page.url().split("/projects/")[1].split("/")[0];
  });

  test("generates ten options and selects one", async ({ page }) => {
    await page.goto(`/dashboard/projects/${projectId}/titles`);
    await page.getByRole("button", { name: /generate 10 title options/i }).click();
    await expect(page.getByRole("button", { name: /use this title/i })).toHaveCount(11, {
      timeout: 15000,
    }); // ten options + the custom form

    await page
      .getByRole("button", { name: /use this title/i })
      .first()
      .click();
    await expect(page.getByText("Selected")).toBeVisible();
    await expect(page.getByText(/current choice/i)).toBeVisible();
    await expect(
      page.getByRole("link", { name: /continue to outline builder/i }),
    ).toBeVisible();
  });

  test("a custom title can replace a generated selection", async ({ page }) => {
    await page.goto(`/dashboard/projects/${projectId}/titles`);
    await page.getByLabel("Title", { exact: true }).fill("My Own Custom Title");
    await page.getByLabel(/subtitle/i).fill("A Subtitle I Wrote Myself");
    await page
      .getByRole("button", { name: /use this title/i })
      .last()
      .click();
    await expect(page.getByText(/current choice/i)).toBeVisible();
    await expect(page.getByText("My Own Custom Title")).toBeVisible();
  });
});

test.describe("outline journey", () => {
  test.skip(
    !process.env.E2E_CLERK_USER_EMAIL,
    "Requires Clerk test credentials, a test database, and AI_PROVIDER=mock (see docs/testing.md)",
  );

  let projectId: string;

  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard/projects/new");
    await page.getByLabel(/working project title/i).fill("Outline Journey Book");
    await page.getByRole("button", { name: /create and start planning/i }).click();
    await page.waitForURL(/\/plan\?step=book-vision/);
    projectId = page.url().split("/projects/")[1].split("/")[0];

    await page.goto(`/dashboard/projects/${projectId}/outline`);
    await page.getByRole("button", { name: /generate outline/i }).click();
    await expect(page.getByRole("heading", { name: /chapter 1/i })).toBeVisible({
      timeout: 15000,
    });
  });

  test("generated outline renders chapters in the editor", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Introduction" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Conclusion" })).toBeVisible();
    await expect(page.getByLabel("Chapter title").first()).toHaveValue(/.+/);
  });

  test("edits autosave and survive a reload", async ({ page }) => {
    const title = page.getByLabel("Chapter title").first();
    await title.fill("A Chapter I Renamed");
    await expect(page.getByText(/^Saved$/)).toBeVisible({ timeout: 15000 });

    await page.reload();
    await expect(page.getByLabel("Chapter title").first()).toHaveValue("A Chapter I Renamed");
  });

  test("chapters can be added, reordered, and removed", async ({ page }) => {
    const before = await page.getByLabel("Chapter title").count();
    await page.getByRole("button", { name: /add chapter/i }).click();
    await expect(page.getByLabel("Chapter title")).toHaveCount(before + 1);

    await page.getByLabel("Chapter title").last().fill("Brand New Chapter");
    await page.getByRole("button", { name: `Move chapter ${before + 1} up` }).click();
    await expect(page.getByLabel("Chapter title").nth(before - 1)).toHaveValue(
      "Brand New Chapter",
    );

    await page.getByRole("button", { name: `Remove chapter ${before}` }).click();
    await expect(page.getByLabel("Chapter title")).toHaveCount(before);
  });

  test("review page shows the outline and approves it", async ({ page }) => {
    await page.goto(`/dashboard/projects/${projectId}/outline/review`);
    await expect(page.getByRole("heading", { name: /review your outline/i })).toBeVisible();
    await expect(page.getByText(/version 1/i)).toBeVisible();

    await page.getByRole("button", { name: /approve this outline/i }).click();
    await expect(page.getByRole("button", { name: /outline approved/i })).toBeVisible();
    await expect(page.getByText("Approved").first()).toBeVisible();
  });

  test("editing after approval moves the outline back to draft", async ({ page }) => {
    await page.goto(`/dashboard/projects/${projectId}/outline/review`);
    await page.getByRole("button", { name: /approve this outline/i }).click();
    await expect(page.getByRole("button", { name: /outline approved/i })).toBeVisible();

    await page.goto(`/dashboard/projects/${projectId}/outline`);
    await page.getByLabel("Chapter title").first().fill("Changed After Approval");
    await expect(page.getByText(/^Saved$/)).toBeVisible({ timeout: 15000 });

    await page.goto(`/dashboard/projects/${projectId}/outline/review`);
    await expect(page.getByText("Draft")).toBeVisible();
  });

  test("regenerating a fresh outline preserves the old version for restore", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /generate new outline/i }).click();
    await expect(page.getByText(/version 2/i)).toBeVisible({ timeout: 15000 });

    await page.goto(`/dashboard/projects/${projectId}/outline/review`);
    await expect(page.getByText("v1")).toBeVisible();
    await page.getByRole("button", { name: /restore/i }).click();
    await expect(page.getByText(/version 3/i)).toBeVisible({ timeout: 15000 });
  });

  test("generation history lists every request without book content", async ({ page }) => {
    await page.goto(`/dashboard/projects/${projectId}/generations`);
    await expect(page.getByRole("heading", { name: /generation history/i })).toBeVisible();
    await expect(page.getByText("Full outline")).toBeVisible();
    await expect(page.getByText("succeeded").first()).toBeVisible();
  });

  test("usage page reflects consumed generations", async ({ page }) => {
    await page.goto("/dashboard/account/usage");
    await expect(page.getByRole("heading", { name: /ai usage/i })).toBeVisible();
    await expect(page.getByText(/used ·/)).toBeVisible();
  });
});
