# Bugbot review guide — PageTurner AI

Project-specific rules for reviewing pull requests. Flag violations of the
conventions below; they encode the security and architecture decisions this
codebase is built on (see `docs/architecture.md`).

## Authentication & authorization (highest priority)

- **Never trust a user id from the browser.** Server code must derive identity
  from Clerk on the server (`auth()` / `currentUser()` / the `requireAuth()`
  helper in `lib/auth/require-user.ts`). Flag any query, server action, or
  route handler that reads a user id, email, or `clerk_user_id` from request
  body, query params, headers, or form fields to scope data.
- **Every data query must be scoped to the authenticated user.** Reads and
  writes to `projects`, `user_access`, and `resource_progress` must filter by
  the current user's internal `users.id`. Flag any unscoped `select`,
  `update`, or `delete` on user-owned tables.
- **Protected routes stay protected.** `/dashboard(.*)` is guarded in
  `middleware.ts`. Flag changes that narrow the matcher, remove
  `auth.protect()`, or add authenticated app pages outside `/dashboard`
  without an equivalent server-side guard.
- **The `E2E_TESTING` bypass is test-only.** Flag any use of the
  `E2E_TESTING` env var, or the redirect-only middleware branch, in
  production code paths or any non-test config.
- **No credentials in our database.** Clerk owns passwords/sessions. Flag any
  schema column or write intended to store passwords, session tokens, or
  auth secrets.

## Secrets & environment variables

- **Never log or echo secret values.** Error messages and logs may reference
  variable *names* but never their values (see `lib/env.ts`). Flag
  `console.*`/thrown errors that interpolate `process.env.*` values,
  connection strings, tokens, or full caught-error objects that could contain
  them.
- **Client bundles must not receive secrets.** Only `NEXT_PUBLIC_`-prefixed
  vars may be read in client components. Flag a non-`NEXT_PUBLIC_` env var
  used in a `"use client"` file, and flag a `NEXT_PUBLIC_` var that holds a
  secret.
- **No secrets committed.** Flag real keys/tokens/connection strings in any
  tracked file; `.env.example` must contain placeholders only.

## Server vs. client boundary

- Modules that touch the database or secrets must be server-only (import
  `server-only`, as in `lib/db/*` and `lib/auth/*`). Flag DB/secret access
  imported into a `"use client"` component.
- Prefer React Server Components; only add `"use client"` where interactivity
  requires it.

## Database & migrations

- **Never edit an applied migration.** Schema changes go through
  `db/schema/*` followed by a newly generated migration in `db/migrations/`.
  Flag hand-edits to existing migration SQL, or schema changes with no
  accompanying new migration.
- Preserve constraints: unique `clerk_user_id`; one `user_access` row per
  user; unique (`user_id`, `resource_key`) on `resource_progress`; FK cascade
  deletes. Flag changes that drop these without justification.
- Use parameterized Drizzle queries. Flag any raw string-interpolated SQL
  built from user input.

## Validation

- Validate external input (form data, server-action args, route bodies) with
  Zod before use; reuse schemas in `lib/validations/`. Flag unvalidated use
  of request/form input.

## Scope discipline (Phase 1)

- Stripe and AI-provider (Anthropic) code are intentionally absent in this
  phase. Flag additions of payment or AI-generation logic here — they belong
  in later phases.

## Style

- Match existing conventions; don't nitpick formatting that Prettier/ESLint
  already enforce. Prioritize correctness, security, and data-scoping issues
  over cosmetics.
