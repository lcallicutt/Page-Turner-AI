# Environment Variables

Copy `.env.example` to `.env.local` and fill in real values. Never commit
`.env.local` (it is gitignored) or place secrets anywhere in the repository.

## Required

| Variable                            | Where to get it                             | Used by                       |
| ----------------------------------- | ------------------------------------------- | ----------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk dashboard → API keys                  | Clerk browser SDK             |
| `CLERK_SECRET_KEY`                  | Clerk dashboard → API keys                  | Clerk server SDK / middleware |
| `DATABASE_URL`                      | Neon dashboard → connection string (pooled) | Drizzle / migrations          |

## Recommended (route configuration)

These make Clerk use the app's own pages; the defaults in `.env.example`
work as-is:

| Variable                                          | Value        |
| ------------------------------------------------- | ------------ |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`                   | `/sign-in`   |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL`                   | `/sign-up`   |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | `/dashboard` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | `/dashboard` |

## Test-only

| Variable                                           | Purpose                                                                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `E2E_TESTING=1`                                    | Replaces Clerk middleware with a redirect-only guard for hermetic Playwright runs. **Never set in production.** Set automatically by `playwright.config.ts`. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE`                   | Optional path to a system Chromium for sandboxed CI environments.                                                                                            |
| `E2E_CLERK_USER_EMAIL` / `E2E_CLERK_USER_PASSWORD` | Enables the authenticated-dashboard e2e spec (see `docs/testing.md`).                                                                                        |

## Validation

`lib/env.ts` validates server variables with Zod on first use. Errors list
the offending variable **names** only — values are never logged or echoed.
Client-exposed variables must be prefixed `NEXT_PUBLIC_` and must never
contain secrets.

## Vercel

Set the same variables in Vercel → Project → Settings → Environment
Variables (Production + Preview). See `docs/deployment.md`.
