import { test as base } from "@playwright/test";

/**
 * E2E tests run without real third-party credentials, so all external
 * requests (e.g. the Clerk browser script) are blocked. Tests assert against
 * the app's own server-rendered output, which keeps them hermetic and
 * deterministic in CI.
 */
export const test = base.extend({
  context: async ({ context }, run) => {
    await context.route(
      (url) => url.hostname !== "127.0.0.1" && url.hostname !== "localhost",
      (route) => route.abort(),
    );
    await run(context);
  },
});

export { expect } from "@playwright/test";
