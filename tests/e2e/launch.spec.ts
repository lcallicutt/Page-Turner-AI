import { expect, test } from "./fixtures";

/**
 * Phase 7: launch planning. Hermetic — no Clerk, no database, no AI.
 * Everything behind these routes is an author's launch record, and the
 * AI endpoint must refuse anonymous callers for every tool without
 * leaking a prompt, a stack, or a provider detail.
 */
const PROJECT = "11111111-1111-4111-8111-111111111111";
const CAMPAIGN = "22222222-2222-4222-8222-222222222222";

const ROUTES = [
  "",
  "/readiness",
  "/strategy",
  "/timeline",
  "/calendar",
  "/checklist",
  "/assets",
  "/emails",
  `/emails/${CAMPAIGN}`,
  "/social",
  `/social/${CAMPAIGN}`,
  "/cover-reveal",
  "/launch-team",
  "/reviews",
  "/results",
  "/retrospective",
  "/history",
];

test.describe("launch routes require authentication", () => {
  for (const route of ROUTES) {
    test(`launch${route || " overview"} redirects a signed-out visitor`, async ({ page }) => {
      await page.goto(`/dashboard/projects/${PROJECT}/launch${route}`);
      await expect(page).toHaveURL(/sign-in/);
    });
  }

  for (const resource of [
    "ebook-launch-checklist",
    "email-launch-swipe-file",
    "social-media-launch-pack",
  ]) {
    test(`the ${resource} resource requires a session`, async ({ page }) => {
      await page.goto(`/dashboard/resources/${resource}`);
      await expect(page).toHaveURL(/sign-in/);
    });
  }
});

test.describe("the launch AI endpoint refuses anonymous callers", () => {
  const AI = `/api/projects/${PROJECT}/ai/launch`;

  test("POST answers 401", async ({ request }) => {
    const response = await request.post(AI, { data: { tool: "strategy" } });
    expect(response.status()).toBe(401);
  });

  test("every tool is refused the same way", async ({ request }) => {
    for (const tool of [
      "strategy",
      "email-campaign",
      "email-message",
      "email-revision",
      "subject-lines",
      "social-campaign",
      "social-post",
      "platform-adaptation",
      "cover-reveal",
      "outreach",
      "review-request",
      "retrospective",
    ]) {
      const response = await request.post(AI, { data: { tool } });
      expect(response.status(), tool).toBe(401);
      const body = await response.json();
      expect(body.ok).toBe(false);
    }
  });

  test("the refusal never leaks internals or prompts", async ({ request }) => {
    const response = await request.post(AI, { data: { tool: "email-campaign" } });
    const text = await response.text();
    expect(text).not.toMatch(/anthropic|api[_-]?key|stack|prompt|system/i);
  });

  test("an unsupported method is not a way in", async ({ request }) => {
    const response = await request.get(AI);
    expect([401, 404, 405]).toContain(response.status());
  });
});
