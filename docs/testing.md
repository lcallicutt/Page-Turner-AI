# Testing

## Unit tests (Vitest)

```bash
npm run test        # single run
npm run test:watch  # watch mode
```

Located in `tests/unit/`. Current coverage:

- `env.test.ts` — environment validation: missing/invalid vars produce
  descriptive errors that never echo values.
- `schema.test.ts` — database schema shape: table names, columns, unique
  constraints, and foreign keys for all four Phase 1 tables.
- `navigation.test.tsx` — navigation config integrity, footer link
  rendering, and the six Resource Vault definitions.

Vitest runs with jsdom and Testing Library; the `server-only` package is
aliased to a no-op so server modules can be imported in tests
(`vitest.config.ts`).

## End-to-end tests (Playwright)

```bash
npm run test:e2e
```

Located in `tests/e2e/`. Playwright starts the dev server itself
(`webServer` in `playwright.config.ts`) with `E2E_TESTING=1`.

### Hermetic mode (default)

E2E runs need no third-party credentials:

- `E2E_TESTING=1` swaps Clerk's middleware for an equivalent redirect-only
  guard (`middleware.ts`), so `/dashboard(.*)` still redirects to
  `/sign-in` — which is exactly what the auth specs assert.
- `tests/e2e/fixtures.ts` blocks all non-localhost network requests, so
  tests exercise only the app's own server-rendered output.

Current specs:

- `public.spec.ts` — homepage hero + navigation, main nav links
  (features/pricing/faq), privacy and terms pages.
- `auth.spec.ts` — unauthenticated `/dashboard` and `/dashboard/resources`
  redirect to sign-in; plus a skipped authenticated-shell spec (below).

### Authenticated mode (optional)

The "authenticated dashboard" spec is skipped unless
`E2E_CLERK_USER_EMAIL` / `E2E_CLERK_USER_PASSWORD` are set. Enabling it
properly requires a Clerk **test instance** and the `@clerk/testing`
package to automate sign-in; wire that up when test credentials exist.

### Sandboxed CI environments

If Playwright's managed browser download is unavailable, point
`PLAYWRIGHT_CHROMIUM_EXECUTABLE` at a system Chromium binary. Locally, a
normal `npx playwright install` works as usual.

## Static quality gates

```bash
npm run typecheck    # TypeScript strict mode
npm run lint         # ESLint (next/core-web-vitals + TS + prettier compat)
npm run format:check # Prettier
```
