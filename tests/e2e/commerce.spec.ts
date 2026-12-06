import { expect, test } from "@playwright/test";

/**
 * Hermetic commerce specs — no Clerk credentials, no Whop, no database
 * writes. They pin the security boundaries: protected routes redirect,
 * the webhook gate rejects unsigned calls, the purchase-complete page
 * never grants anything, and the checkout CTA cannot be a broken link.
 * Signed-in journeys are credential-gated and documented in
 * docs/testing.md.
 */

test.describe("commerce routes require authentication", () => {
  const protectedPaths = [
    "/dashboard/account/purchases",
    "/dashboard/admin/commerce",
    "/dashboard/admin/commerce/products",
    "/dashboard/admin/commerce/customers",
    "/dashboard/admin/commerce/purchases",
    "/dashboard/admin/commerce/entitlements",
    "/dashboard/admin/commerce/events",
    "/dashboard/admin/commerce/reconciliation",
  ];
  for (const path of protectedPaths) {
    test(`${path} redirects signed-out visitors to sign-in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/sign-in/);
    });
  }
});

test.describe("purchase-complete page", () => {
  test("renders for signed-out visitors and asks them to sign in", async ({ page }) => {
    await page.goto("/welcome/founder");
    await expect(page.getByText(/verify/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /sign in/i }).first()).toBeVisible();
  });

  test("query parameters cannot fake a paid state", async ({ page }) => {
    await page.goto("/welcome/founder?paid=true&success=true&payment_id=pay_fake");
    // The page shows the same verification copy — no access-granted state.
    await expect(page.getByText(/verify/i).first()).toBeVisible();
    await expect(page.getByText(/you're all set/i)).toHaveCount(0);
  });
});

test.describe("checkout CTA", () => {
  test("pricing page never renders a broken checkout link", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page.getByText(/founder/i).first()).toBeVisible();
    // Without NEXT_PUBLIC_FOUNDER_CHECKOUT_URL configured there must be
    // no anchor pointing at a placeholder/broken checkout destination.
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((anchors) => anchors.map((a) => a.getAttribute("href")));
    for (const href of hrefs) {
      expect(href ?? "").not.toContain("undefined");
      expect(href ?? "").not.toBe("#");
    }
  });
});

test.describe("webhook endpoint", () => {
  test("is reachable without a session but refuses unsigned calls", async ({ request }) => {
    const response = await request.post("/api/webhooks/whop", {
      data: { id: "evt_e2e", type: "payment.succeeded", data: {} },
    });
    // Not 401-from-middleware (that would mean the route demands a user
    // session); the 401 comes from signature verification.
    expect(response.status()).toBe(401);
    const json = (await response.json()) as { ok: boolean; error: string };
    expect(json.ok).toBe(false);
    expect(json.error).toBe("Invalid signature");
  });

  test("rejects garbage bodies without leaking internals", async ({ request }) => {
    const response = await request.post("/api/webhooks/whop", {
      headers: { "content-type": "text/plain" },
      data: "not json at all",
    });
    expect([400, 401]).toContain(response.status());
    const body = await response.text();
    expect(body).not.toMatch(/stack|TypeError|at /);
  });

  test("GET is not a way in", async ({ request }) => {
    const response = await request.get("/api/webhooks/whop");
    expect([404, 405]).toContain(response.status());
  });
});

test.describe("health endpoint", () => {
  test("reports booleans only — no secrets, no ids", async ({ request }) => {
    const response = await request.get("/api/health");
    expect([200, 503]).toContain(response.status());
    const json = (await response.json()) as Record<string, unknown>;
    expect(typeof json.application).toBe("boolean");
    expect(typeof json.database).toBe("boolean");
    expect(typeof json.commerceConfigured).toBe("boolean");
    const raw = JSON.stringify(json);
    expect(raw).not.toMatch(/whsec|sk_|api[_-]?key|biz_/i);
  });
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("purchase-complete page works at phone width", async ({ page }) => {
    await page.goto("/welcome/founder");
    await expect(page.getByText(/verify/i).first()).toBeVisible();
    // No horizontal scroll.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflow).toBe(false);
  });

  test("account purchases page redirects cleanly at phone width", async ({ page }) => {
    await page.goto("/dashboard/account/purchases");
    await expect(page).toHaveURL(/\/sign-in/);
  });
});

test.describe("accessibility", () => {
  test("purchase-complete page is keyboard navigable to its primary action", async ({
    page,
  }) => {
    await page.goto("/welcome/founder");
    // Tab until a link/button receives focus; the primary CTA must be
    // reachable by keyboard alone.
    let focusedActionable = false;
    for (let i = 0; i < 15 && !focusedActionable; i += 1) {
      await page.keyboard.press("Tab");
      focusedActionable = await page.evaluate(() => {
        const el = document.activeElement;
        return !!el && (el.tagName === "A" || el.tagName === "BUTTON");
      });
    }
    expect(focusedActionable).toBe(true);
  });
});
