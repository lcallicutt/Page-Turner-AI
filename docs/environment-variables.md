# Environment Variables

Copy `.env.example` to `.env.local` and fill in real values. Never commit
`.env.local` (it is gitignored) or place secrets anywhere in the repository.

## Required

| Variable                            | Where to get it                             | Used by                       |
| ----------------------------------- | ------------------------------------------- | ----------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk dashboard → API keys                  | Clerk browser SDK             |
| `CLERK_SECRET_KEY`                  | Clerk dashboard → API keys                  | Clerk server SDK / middleware |
| `DATABASE_URL`                      | Neon dashboard → connection string (pooled) | Drizzle / migrations          |

## AI generation (Phase 3)

Validated separately (`getAiEnv`) and only when an AI feature runs, so
database tooling never demands an Anthropic key.

| Variable                   | Default         | Purpose                                                                                    |
| -------------------------- | --------------- | ------------------------------------------------------------------------------------------ |
| `AI_PROVIDER`              | `anthropic`     | `anthropic` for real generation; `mock` for tests and credential-free local development    |
| `ANTHROPIC_API_KEY`        | —               | Required when `AI_PROVIDER=anthropic`. Server-side only; never `NEXT_PUBLIC_`.             |
| `ANTHROPIC_MODEL`          | `claude-opus-5` | Model used for all generations                                                             |
| `AI_DEFAULT_MAX_TOKENS`    | `8192`          | Upper bound on generated tokens per request (256–64000)                                    |
| `AI_REQUEST_TIMEOUT_MS`    | `90000`         | Abort a provider request after this long (1s–10min)                                        |
| `AI_MONTHLY_DEFAULT_LIMIT` | `50`            | Monthly generation allowance when no per-user override is set (see `docs/usage-limits.md`) |

## Recommended (route configuration)

These make Clerk use the app's own pages; the defaults in `.env.example`
work as-is:

| Variable                                          | Value        |
| ------------------------------------------------- | ------------ |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`                   | `/sign-in`   |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL`                   | `/sign-up`   |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | `/dashboard` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | `/dashboard` |

## Export storage (Phase 5)

| Variable                | Required | Purpose                                                                                            |
| ----------------------- | -------- | -------------------------------------------------------------------------------------------------- |
| `BLOB_READ_WRITE_TOKEN` | Prod     | Vercel Blob credential. When present, exports are stored as **private** blobs.                     |
| `EXPORT_STORAGE_DIR`    | Dev      | Directory for generated files when no blob token is set. Defaults to a path under the OS temp dir. |

Neither is ever sent to the browser, and generated files are never served
from a storage URL — every download is streamed through
`GET /api/exports/[exportId]/download` after an ownership check. See
`docs/export-storage.md`.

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
