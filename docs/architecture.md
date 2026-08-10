# Architecture

PageTurner AI is a Next.js App Router application deployed on Vercel, with
Clerk for authentication and Neon PostgreSQL (via Drizzle ORM) for data.

## Stack

| Concern          | Technology                                                  |
| ---------------- | ----------------------------------------------------------- |
| Framework        | Next.js 15 (App Router, React Server Components, Turbopack) |
| Language         | TypeScript (strict mode)                                    |
| Styling          | Tailwind CSS 4 + shadcn/ui (Radix primitives)               |
| Database         | Neon PostgreSQL (serverless HTTP driver)                    |
| ORM / migrations | Drizzle ORM + drizzle-kit                                   |
| Authentication   | Clerk (`@clerk/nextjs`)                                     |
| Validation       | Zod (env vars, form/action inputs)                          |
| Forms            | React Hook Form + `@hookform/resolvers` (used from Phase 2) |
| Unit tests       | Vitest + Testing Library                                    |
| E2E tests        | Playwright                                                  |
| Hosting          | Vercel                                                      |

## Directory layout

```
app/
  (marketing)/      Public pages: /, /features, /pricing, /faq, /privacy, /terms
  (auth)/           Clerk sign-in and sign-up (catch-all routes)
  dashboard/        Protected app shell: overview, projects, resources, account
components/
  ui/               shadcn/ui primitives (vendored)
  layout/           Site + dashboard chrome (headers, sidebar, nav)
  marketing/        Marketing-specific sections (as they grow)
  dashboard/        Dashboard widgets (project cards, menus, dialogs)
  planning/         Wizard shell, fields, step forms, chapter planner
  shared/           Cross-cutting pieces (logo)
lib/
  actions/          Server actions (projects, planning) + shared result type
  auth/             requireAuth guard, current-user resolution, Clerk→DB sync
  db/               Drizzle client (lazy) + ownership-scoped query helpers
  planning/         Steps, progress model, writing-plan maths (pure, tested)
  validations/      Zod schemas shared by forms and server actions
  env.ts            Environment validation (lazy, never echoes values)
  navigation.ts     Nav config (single source of truth, unit-tested)
  resources.ts      Resource Vault definitions
db/
  schema/           Drizzle table definitions
  migrations/       Generated SQL migrations (committed)
types/              Shared type re-exports
hooks/              Client hooks (as they grow)
tests/
  unit/             Vitest (+ test-data factories)
  integration/      Vitest against a real PostgreSQL database (opt-in)
  e2e/              Playwright
docs/               Project documentation
```

## Key decisions

### Server-first rendering

Pages default to React Server Components. Client components are used only
where interactivity requires it (mobile nav sheet, active-link highlighting,
Radix primitives). Server-side logic lives in `lib/` modules marked with
`server-only` so it can never leak into client bundles.

### Route protection

`middleware.ts` runs `clerkMiddleware` and calls `auth.protect()` for
`/dashboard(.*)`. Every server page/action additionally derives the user via
`requireAuth()` / `auth()` on the server — user ids are **never** accepted
from the browser. An `E2E_TESTING=1` escape hatch replaces Clerk's middleware
with an equivalent redirect-only guard for hermetic tests (see
`docs/testing.md`); it must never be set in production.

### User synchronization (Clerk → database)

Implemented as **server-side lazy sync** (`lib/auth/sync-user.ts`): on every
authenticated dashboard entry, the local `users` row is upserted keyed on the
unique `clerk_user_id`, and a default `user_access` row is created if absent.

Why this over a Clerk webhook (for now):

- **Cannot miss events.** Webhook deliveries can fail or arrive before the
  app is deployed; lazy sync self-heals on the next request.
- **No extra secret/endpoint.** No `CLERK_WEBHOOK_SIGNING_SECRET`, no public
  unauthenticated endpoint to defend in Phase 1.
- **Idempotent.** `INSERT … ON CONFLICT (clerk_user_id) DO UPDATE` makes
  duplicates impossible.

A webhook (`user.updated`, `user.deleted`) can be added later for
near-real-time profile propagation and account-deletion cleanup; the upsert
already tolerates that coexistence.

### Environment validation

`lib/env.ts` validates server env vars with Zod **lazily** (on first use),
so `next build` and tooling never require real secrets, while any runtime
path that touches the DB or auth fails fast with a descriptive error that
lists variable _names_ only — never values.

### Database access

`lib/db/index.ts` creates the Drizzle client lazily over Neon's serverless
**WebSocket** driver (`Pool`), which is required because several flows need
real transactions — Neon's HTTP driver rejects them outright. See
docs/database.md. All query helpers scope reads and writes by the
authenticated user's id resolved server-side, and helpers that participate
in a caller's transaction accept a `DbExecutor` so the reads and writes
share one snapshot.

### Mutations: server actions

Mutations are Server Actions in `lib/actions/`, not route handlers — the app
has no external API consumers, and actions keep validation, authorization, and
the database call in one server-side unit. Route handlers are reserved for
webhooks, integrations, and the Phase 3 AI **generation** endpoints
(`app/api/projects/[projectId]/ai/*`), which are expensive provider calls
with their own HTTP status semantics (429 limit, 409 duplicate); the
decisions _about_ generated content (accept/select/save/approve) remain
server actions. See `docs/ai-architecture.md`.

Every action follows the same shape:

1. Resolve the caller with `getCurrentUserId()` (no client input involved).
2. Parse the payload with a Zod schema.
3. Verify ownership with an owner-scoped query.
4. Perform the write, using a transaction when more than one table changes.
5. Return an `ActionResult` — a fixed, user-safe message on failure.

See `docs/security.md` for the guarantees this provides.

### Progress is derived, never asserted

Planning progress and project progress are computed from saved answers
(`lib/planning/progress.ts`) and re-derived server-side after every save. The
client cannot report its own progress. See `docs/progress-model.md`.

## Prepared extension points (later phases)

- **Payments (Stripe):** `user_access` already models entitlements
  (`access_level`, `founder_status`); a Stripe webhook will write to it.
  No Stripe code exists yet by design.
- **AI provider (Anthropic):** delivered in Phase 3 — provider abstraction
  in `lib/ai/` (Anthropic + mock), monthly usage accounting in
  `ai_usage_periods`, versioned prompts, and append-only outline versioning.
  See `docs/ai-architecture.md`, `docs/ai-prompts.md`,
  `docs/usage-limits.md`.
- **Book workflow:** Phase 2 delivered the planning pipeline
  (`book-vision` → `reader-avatar` → `positioning` → `writing-plan` →
  `chapter-plan` → `plan-summary`); Phase 3 added positioning, titles, and
  outline versioning; Phase 4 added the chapter writing studio; Phase 5
  added editing, formatting, and export; Phase 6 added publishing
  preparation; Phase 7 added launch planning and marketing — the journey
  now runs planning → launch and reaches 100 exactly when the author's
  selected launch journey completes (`lib/launch/`, weighted in
  `lib/planning/progress.ts`, documented in docs/launch-architecture.md
  and docs/launch-readiness.md). The product prepares and guides; the
  author sends, posts, and executes — no sending, posting, retailer, or
  payment integration exists. Phase 8 added commerce: Whop is the
  commerce layer behind a provider-neutral entitlement service — the
  local database is the canonical authorization state, webhooks are
  verified and idempotent, and no page load ever calls Whop. See
  docs/commerce-architecture.md.
- **Export (DOCX, PDF):** delivered in Phase 5. Chapter content is stored
  as a small, strictly-validated HTML subset
  (`lib/manuscript/rich-text.ts`) precisely so an exporter can walk it
  without parsing arbitrary markup; `lib/manuscript/assemble-manuscript.ts`
  turns it into one format-neutral document that the preview and both
  renderers read. Files live in blob storage, never in PostgreSQL, and
  are streamed only through an ownership-checked route. Direct KDP
  submission is **not** built and nothing claims a retailer will accept a
  file. See `docs/exports.md`, `docs/export-storage.md`.
- **Manuscript:** Phase 4 delivered chapter writing — the workspace,
  rich-text editing with autosave, full-chapter and section generation,
  AI editing on a selection, append-only chapter versions, and chapter
  approval. See `docs/phase-4-chapter-studio.md`.
- **Editing and review:** Phase 5 delivered deterministic checks, batched
  AI review that never overstates its coverage, a findings workflow,
  manuscript-wide find and replace, front and back matter, format
  profiles, a preview that renders data rather than markup, and validated
  DOCX and PDF export. See `docs/phase-5-edit-format-export.md`.
