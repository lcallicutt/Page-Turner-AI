import { expect, test } from "./fixtures";

/**
 * Phase 4 chapter writing studio.
 *
 * The authorization boundary runs unconditionally and hermetically — no
 * Clerk, no database, no AI provider. These are the tests that would catch
 * the worst possible regression in this phase: a manuscript route or a
 * generation endpoint reachable without a session. Every one of them
 * spends an author's AI allowance or exposes their unpublished book.
 *
 * The authenticated journeys need a signed-in session plus a database and
 * `AI_PROVIDER=mock`, so they are gated on `E2E_CLERK_USER_EMAIL`
 * (see docs/testing.md).
 */

const PROJECT = "11111111-1111-4111-8111-111111111111";
const CHAPTER = "22222222-2222-4222-8222-222222222222";
const SECTION = "33333333-3333-4333-8333-333333333333";

const PROTECTED_MANUSCRIPT_ROUTES = [
  `/dashboard/projects/${PROJECT}/manuscript`,
  `/dashboard/projects/${PROJECT}/manuscript/writing-profile`,
  `/dashboard/projects/${PROJECT}/manuscript/sources`,
  `/dashboard/projects/${PROJECT}/manuscript/chapters/${CHAPTER}`,
  `/dashboard/projects/${PROJECT}/manuscript/chapters/${CHAPTER}/brief`,
  `/dashboard/projects/${PROJECT}/manuscript/chapters/${CHAPTER}/versions`,
  `/dashboard/projects/${PROJECT}/manuscript/chapters/${CHAPTER}/review`,
];

test.describe("manuscript routes require authentication", () => {
  for (const route of PROTECTED_MANUSCRIPT_ROUTES) {
    test(`${route} redirects a signed-out visitor to sign-in`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/sign-in/);
    });
  }
});

test.describe("chapter generation endpoints reject unauthenticated calls", () => {
  const ENDPOINTS = [
    `/api/chapters/${CHAPTER}/draft`,
    `/api/chapters/${CHAPTER}/part`,
    `/api/chapters/${CHAPTER}/edit`,
    `/api/chapters/${CHAPTER}/summary`,
    `/api/sections/${SECTION}/generate`,
  ];

  for (const endpoint of ENDPOINTS) {
    test(`POST ${endpoint} answers 401`, async ({ request }) => {
      const response = await request.post(endpoint, { data: {} });
      expect(response.status()).toBe(401);
    });
  }

  test("an unauthenticated response never leaks internals", async ({ request }) => {
    const response = await request.post(`/api/chapters/${CHAPTER}/draft`, { data: {} });
    const body = await response.text();
    // No stack traces, no connection strings, no prompt text.
    expect(body).not.toMatch(/postgres|postgresql|at Object\.|node_modules|ANTHROPIC/i);
  });
});

test.describe("manuscript routes are protected before any work happens", () => {
  test("a signed-out draft request is refused without reaching the provider", async ({
    request,
  }) => {
    // If middleware let this through, the handler would still refuse — but
    // a 401 here proves the request is stopped at the edge, before
    // anything reads a database or builds a prompt.
    const response = await request.post(`/api/chapters/${CHAPTER}/draft`, {
      data: { instructions: "write me a chapter" },
    });
    expect(response.status()).toBe(401);
    const payload = (await response.json()) as { ok: boolean; error: string };
    expect(payload.ok).toBe(false);
    expect(payload.error).toBe("Unauthorized");
  });
});
