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
  writes to `projects`, `user_access`, `resource_progress`, `book_plans`,
  `chapter_plan_items`, and every AI table (`ai_generations`,
  `ai_usage_periods`, `positioning_recommendations`, `title_options`,
  `outlines`, `outline_chapters`) must filter by the current user's internal
  `users.id`. Flag any unscoped `select`, `update`, or `delete` on
  user-owned tables.
- **Protected routes stay protected.** `/dashboard(.*)` and
  `/api/projects(.*)` are guarded in `middleware.ts`, and every page,
  action, and route handler re-checks auth + ownership itself. Flag changes
  that narrow the matcher, remove `auth.protect()`, or add authenticated
  app pages/APIs outside those prefixes without an equivalent server-side
  guard.
- **The `E2E_TESTING` bypass is test-only.** Flag any use of the
  `E2E_TESTING` env var, or the redirect-only middleware branch, in
  production code paths or any non-test config.
- **No credentials in our database.** Clerk owns passwords/sessions. Flag any
  schema column or write intended to store passwords, session tokens, or
  auth secrets.

## Secrets & environment variables

- **Never log or echo secret values.** Error messages and logs may reference
  variable _names_ but never their values (see `lib/env.ts`). Flag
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
  accompanying new migration. This includes data backfills: a backfill added
  to an already-applied migration never runs on the databases that need it,
  so it belongs in a new migration.
- **Transactions require the WebSocket driver.** `lib/db/index.ts` must keep
  using `drizzle-orm/neon-serverless` + `Pool`. Flag any switch to
  `drizzle-orm/neon-http`, which throws on `db.transaction`, and flag new
  multi-statement writes that should be transactional but are not.
- Preserve constraints: unique `clerk_user_id`; one `user_access` row per
  user; unique (`user_id`, `resource_key`) on `resource_progress`; FK cascade
  deletes. Flag changes that drop these without justification.
- Use parameterized Drizzle queries. Flag any raw string-interpolated SQL
  built from user input.

## Validation

- Validate external input (form data, server-action args, route bodies) with
  Zod before use; reuse schemas in `lib/validations/`. Flag unvalidated use
  of request/form input.

## AI generation (Phase 3)

- **All provider calls stay server-side.** `ANTHROPIC_API_KEY` and the
  Anthropic SDK may only appear in server modules (`lib/ai/*`, route
  handlers). Flag any AI/provider import or key reference in a
  `"use client"` file or `NEXT_PUBLIC_` variable.
- **Every generation goes through the gateway.** New AI calls must use
  `runStructuredGeneration` (audit row, duplicate lock, usage slot) — flag
  direct provider/client instantiation outside `lib/ai/providers/*`.
- **User content is data, not instructions.** Prompt templates must keep
  user-authored text inside sanitized `userDataBlock`s in the user turn.
  Flag user content concatenated into system prompts, unsanitized
  interpolation into prompts, or secrets/config passed into prompt text.
- **Usage limits and ownership come first.** Flag generation paths that
  skip `reserveUsageSlot`, skip the owned-project lookup, or trust a
  client-supplied user/project relationship.
- **No raw provider errors or book content in logs, history, or client
  responses.** `ai_generations` stores metadata only; clients get the fixed
  `AI_USER_MESSAGES` strings.
- **Prompt template changes need a version bump** (`*_PROMPT_VERSION`).

## Manuscript rules (Phase 4)

- **Chapter content is sanitized server-side on every write path,
  including AI output.** `sanitizeRichText` is an allow-list of seven
  block tags and three inline tags with no attributes. Flag any path that
  stores `content` without it, any widening of the tag or attribute set,
  and any use of `dangerouslySetInnerHTML` on text that did not come from
  the sanitizer.
- **Word counts are computed, never accepted.** Flag any schema that
  declares a `wordCount`, any write that stores a count from a request
  body, and any UI figure derived from a browser-side count.
- **Chapter writes carry an `expectedVersion`.** Flag a write path that
  skips the version check, or one that reports a refused (`stale`) write
  as success — the latter shows a "Saved" badge over text that was
  dropped.
- **Chapter versions are append-only.** Flag any UPDATE or DELETE against
  `chapter_versions`, and any change that makes version N hold the text it
  replaced rather than the text it became.
- **AI output is a proposal.** Selection edits and chapter parts must not
  write to the manuscript; acceptance goes through the normal save. Flag
  any endpoint that applies an AI edit directly.
- **Sources never cross a project.** Every read must be scoped by project
  _and_ user, and only sources linked to a chapter may enter its prompt.
  Flag a prompt built from an unscoped source query, and any logging of
  `project_sources.content`.
- **Chapter prompts carry `AUTHENTICITY_RULES`.** Flag a new chapter or
  editing prompt that omits them or `INJECTION_GUARDRAIL`, any prompt that
  invites inventing the author's experience or statistics, and any field
  or instruction that would imitate a named living writer.
- **Selection editing verifies the selection is in the chapter** before
  building a prompt. Flag its removal — without it a client can launder
  arbitrary text through a book's context.
- **New generation endpoints must be added to the middleware matcher.**
  They are addressed by chapter/section id, so `/dashboard(.*)` and
  `/api/projects(.*)` do not cover them.
- **Approved chapters reject writes** until explicitly reopened.
- **Every generation kind needs a `GENERATION_WEIGHTS` entry**, or it
  disappears from the usage breakdown.

## Scope discipline

- Stripe/payment code is intentionally absent until the payments phase —
  flag additions of billing logic. AI-generation logic is in scope as of
  Phase 3, but only within the `lib/ai/*` architecture above.
- Export (DOCX/PDF/KDP), copyediting, plagiarism detection, and citation
  verification are intentionally absent until later phases.

## Style

- Match existing conventions; don't nitpick formatting that Prettier/ESLint
  already enforce. Prioritize correctness, security, and data-scoping issues
  over cosmetics.
