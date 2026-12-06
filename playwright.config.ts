import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
    // Some sandboxed environments provide a system Chromium instead of the
    // Playwright-managed download; point at it via env var when needed.
    // Also make sure an outbound proxy never intercepts localhost traffic.
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? {
          launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
            // Tests only target localhost; ignore any outbound proxy config.
            args: ["--no-proxy-server"],
          },
        }
      : {}),
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Hermetic auth-bypass mode — see middleware.ts and docs/testing.md.
    // COMMERCE_PROVIDER=mock keeps the webhook route exercising the real
    // signature-rejection path without Whop credentials.
    env: { E2E_TESTING: "1", COMMERCE_PROVIDER: "mock" },
  },
});
