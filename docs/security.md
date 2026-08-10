# Security

## Identity

Clerk owns authentication. PageTurner AI never stores passwords, session
tokens, or any auth credential — `users` holds only a Clerk id, email, and
name.

Two layers protect application routes:

1. **Middleware** (`middleware.ts`) runs `clerkMiddleware` and calls
   `auth.protect()` for `/dashboard(.*)` and `/api/projects(.*)`,
   redirecting signed-out visitors (pages) or returning 401 (APIs).
2. **Per-request checks** — every protected page and every server action
   independently resolves the caller with `requireAuth()` /
   `getCurrentUserId()`. Middleware alone is never treated as sufficient.

`getCurrentUserId()` (`lib/auth/current-user.ts`) is the only sanctioned way
to obtain an owner id. It reads the Clerk session and maps it to the internal
`users.id`; it takes no arguments, so **no request input can influence which
user's data is addressed**.

## Ownership enforcement

Ownership is a **predicate in the query**, not a check after the fact:

```ts
.where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
```

Consequences:

- A project owned by someone else returns `null` — identical to a project that
  does not exist. Pages render a plain not-found, so the response never
  discloses whether the id is real or who owns it.
- `findOwnedProjectWithPlan` performs the ownership lookup first and returns
  early. A non-owner's request never issues a query for the plan or chapters
  at all.
- Child queries (`book_plans`, `chapter_plan_items`) carry their own
  `user_id` predicate as well, so a mistake in one layer is not sufficient to
  leak data.

This is verified two ways: unit tests inspect the generated SQL through
Drizzle's proxy driver, and integration tests run the same functions against a
real PostgreSQL database with two users (see `docs/testing.md`).

## Input validation and mass assignment

Every mutation validates with Zod before touching the database
(`lib/validations/`). Two protections matter most:

- **Discriminated autosave payloads.** `planningStepPayloadSchema` is a
  discriminated union keyed on `step`. Each variant permits only that
  section's fields, so a payload claiming `step: "book-vision"` cannot write a
  positioning column — and no payload can write `userId`, `progressPercentage`,
  or `planningCompletedAt`.
- **Explicit column whitelists.** `updateProjectAction` builds its `set`
  object field by field. Ownership and progress columns are not assignable
  from client input.

All free-text fields are length-bounded (`LIMITS` in
`lib/validations/project.ts`) so a payload cannot balloon a row.

## Destructive actions

- **Delete** requires the user to type the exact project title. The expected
  title is read from the **owned row on the server**; the client's copy is
  never trusted. The delete statement itself is still scoped by
  `user_id`.
- **Archive** is the recommended alternative and is reversible — it sets
  `archived_at` rather than removing data.
- **Duplicate** runs in a transaction so a partial copy cannot be left behind,
  and copies only planning content. Billing, export, and AI-usage records are
  deliberately not copied.
- **Completion** re-validates requirements server-side. A client cannot mark a
  plan complete by calling the action early.

## Logging

`logSafely` records **only the error's name** (`TypeError`, `DatabaseError`,
…) with a scope tag. Error messages, stacks, query text, and connection
strings are never logged, and **planning prose is never logged anywhere** —
what a user writes about their book stays in the database.

Error boundaries log only Next.js's error `digest`.

Activity entries store project titles and step keys only, never answer
content.

## Errors returned to the client

Server actions return a fixed set of human-readable messages
(`GENERIC_ERROR`, `NOT_FOUND_ERROR`, or a specific validation message). No
database error text, constraint name, or stack ever reaches the browser.

## Transactions

Multi-table operations run inside `db.transaction`:

- Project creation (project + book plan + activity)
- Project duplication (project + plan + chapters + activity)
- Chapter plan replacement (delete + reinsert)
- Planning completion (plan update + activity)

## AI generation (Phase 3)

The AI layer follows the same principles, plus a few of its own:

- **Server-side only.** All provider calls happen in route handlers and
  services; `ANTHROPIC_API_KEY` is validated by `getAiEnv()` on the server
  and is never `NEXT_PUBLIC_`-prefixed or sent to the browser.
- **Ownership before generation.** Every generation endpoint re-derives the
  caller from the session and loads the project with the owned-row
  predicate before building a prompt. A non-owner gets the same 404 as a
  missing project. All AI feature tables carry `user_id` and every read is
  owner-scoped (`lib/db/ai.ts`), verified by proxy-driver SQL tests and
  real-database integration tests.
- **Usage limits before spending.** `reserveUsageSlot` performs a guarded
  atomic increment; the provider is only called after a slot is granted,
  and concurrency cannot exceed the limit (docs/usage-limits.md). This also
  acts as the rate limit on the expensive endpoints.
- **Duplicate suppression.** A partial unique index rejects a second
  in-flight generation of the same kind per project — double-clicks and
  replayed requests cannot double-spend.
- **Prompt injection.** User book content is sanitized, wrapped in
  delimited data blocks in the user turn only, and covered by an explicit
  guardrail; system prompts never contain user text, secrets, or business
  logic (docs/ai-prompts.md).
- **Provider errors are opaque.** Raw provider exceptions are mapped to an
  internal code; clients only ever see our fixed messages, and the audit
  trail stores the code — never the provider's message.
- **Private content stays out of logs and history.** `ai_generations` is
  metadata-only; generation logging records error names/codes; prompts and
  outputs are never logged.

## Phase 4: manuscript content

- **Chapter prose is sanitized on every write path.** An allow-list of
  seven block tags and three inline tags, with no attributes at all;
  everything else is discarded by default. `script`, `style`, `iframe`,
  `object`, `embed`, and `template` lose their contents too. This runs on
  AI output as well as browser input — a model is not a trusted source.
- **Word counts are never accepted from a client.** No schema in the
  phase declares one, and every write recomputes from the stored body.
  The dashboard, progress bar, and manuscript status are all derived from
  these numbers.
- **No payload can assert identity, ownership, or approval.** A
  `userId`, `wordCount`, `status`, or `approvedAt` in a request body is
  stripped by the schema rather than honoured. Unit tests assert this
  directly.
- **Chapters are addressed by id, scoped to the owner.** A caller naming
  someone else's chapter and one naming a chapter that never existed get
  byte-identical 404s. Chapter pages also check the URL's project id
  against the chapter's real project, so pairing your own project id with
  someone else's chapter id is still a 404.
- **Sources never cross a project boundary.** `project_sources` holds the
  author's unpublished material. Reads are scoped by project _and_ user,
  the chapter-source join demands the source share the chapter's project,
  and only sources attached to a chapter reach its prompt. Content is
  never written to logs or the activity feed — only titles are.
- **Generation endpoints are named explicitly in middleware.** They are
  addressed by chapter and section id rather than nested under a project,
  so `/dashboard(.*)` and `/api/projects(.*)` would not have covered
  them. An endpoint that spends an author's AI allowance must not be
  reachable without a session. Handlers re-derive the user and re-check
  ownership regardless; fourteen end-to-end tests hold the boundary.
- **AI output never reaches the database unseen.** Selection edits and
  chapter parts return proposals; only an explicit acceptance writes,
  through the ordinary save with its version check.
- **Approved chapters reject writes** until explicitly reopened, so
  finished work cannot be overwritten by a stray generation or a stale tab.
- **Errors stay opaque.** Chapter and section endpoints log only an error
  code or name — never a message, which could carry manuscript text, a
  prompt, or a connection string — and return one of a fixed set of safe
  user-facing strings.

## Editing, formatting, and export (Phase 5)

- **Export downloads are the sharpest edge in the product.** It is the
  only route that streams a file, and the file is an unpublished book.
  `GET /api/exports/[exportId]/download` derives the user from the
  session, resolves the export with the owner id in the WHERE clause, and
  sends `Cache-Control: private, no-store` so no shared cache keeps a
  copy. The route is inside the middleware matcher, so an anonymous
  request is refused at the edge.
- **Stored blobs are private.** `VercelBlobStorage` uploads with
  `access: "private"`. A public blob URL is a permanent, unauthenticated
  link to someone's manuscript.
- **Local storage is path-traversal guarded** after path resolution, not
  by inspecting the key — checking before resolution is how
  `..%2F..%2Fetc%2Fpasswd` gets through.
- **Filenames are sanitized**: apostrophes stripped before slugging, dot
  runs collapsed, Windows reserved device names prefixed, and
  `Content-Disposition` quoted and escaped with an RFC 5987 fallback.
- **The preview renders data, not markup.** It builds React elements from
  the assembled document's typed text runs, so manuscript content is
  escaped as a child rather than interpolated into HTML.
  `dangerouslySetInnerHTML` is absent from the preview and must stay
  absent.
- **Ids from query strings are never trusted.** The findings filters are
  whitelisted; a chapter id from the URL is honoured only if it belongs
  to this author's own manuscript; an export id must belong to both the
  user and the project in the path.
- **A model cannot block an export.** `blocking` is absent from the
  severity enum a review may return, so no model output can lock an
  author out of publishing their own book.
- **A review cannot rewrite the book.** No field in the review schema can
  carry a chapter, `suggested_text` is bounded, findings are capped at
  25, and findings quoting text absent from the manuscript are discarded
  before storage.
- **Manuscript-wide replacement is confirm-then-apply.** The server acts
  on the explicit chapter list the author was shown, never on a scope it
  re-derives, and every changed chapter is version-snapshotted first.
- **Review and export errors stay opaque.** Failures are logged by error
  name only and answered with one of a fixed set of safe strings; a batch
  failure logs a name and nothing about the manuscript.

## Publishing preparation (Phase 6)

- **The product never touches Amazon.** No login, no submission, no
  scraping, no session tokens. Listing verification is recorded human
  observation; no flag is ever set by the system.
- **No credentials or financial data, structurally.** No schema field can
  hold a password, tax ID, or bank detail; account checklist items track
  only that a step was done, and the copy directs those details to
  Amazon's own forms.
- **External URLs are https-only, bounded, and credential-free**,
  validated by `externalUrlSchema` before storage, and never fetched
  server-side.
- **Completion state is recorded, readiness is derived.** Actions record
  what the author did; `derivePublishingState` recomputes every flag from
  rows. Client-supplied scores, royalties, and statuses change nothing.
- **Royalty estimates are computed server-side** from author-entered
  rates, stored with their assumptions and calculation version, and
  labelled estimates everywhere.
- **Publishing AI tools** run behind the shared gateway with the same
  injection guardrails; output is advice — drafts to approve, unselected
  ideas, summaries that cannot change state.

## Transport and headers

`next.config.ts` sets `X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, and a restrictive `Permissions-Policy` on all routes.

## Test-only escape hatch

`E2E_TESTING=1` replaces Clerk's middleware with a redirect-only guard so
end-to-end tests can run without third-party credentials. It enforces the same
route protection (signed-out visitors never reach `/dashboard`) and is set
only by `playwright.config.ts`. **It must never be set in any deployed
environment**, which is called out in `docs/environment-variables.md` and
`docs/deployment.md`.

## Secrets

No secret is committed. `.env.example` holds placeholders only, `.env*` is
gitignored (except the example), and `lib/env.ts` validates configuration
while reporting variable **names** only — never values. Only
`NEXT_PUBLIC_`-prefixed variables reach the browser, and none of them is a
secret.

## Launch boundaries (Phase 7)

- No social-platform, email-provider, Amazon, Whop, or Stripe
  credentials are stored anywhere; no sending, posting, retailer, or
  payment integration exists.
- Launch URLs (sales/checkout/retailer/evidence/destination) reuse the
  https-only, credential-free `externalUrlSchema` and are never fetched
  server-side.
- Every launch table carries `user_id` ownership predicates; foreign
  records 404 identically to missing ones; campaign/message/post/
  contact child-resources are re-checked on every mutation.
- Email HTML — manual and AI alike — passes the shared allow-list
  sanitizer; social captions and outreach bodies are stripped to plain
  text.
- Contacts are author-entered with a recorded consent basis; contact
  identity never enters AI prompts, activity summaries, or launch
  events.
- Completion, readiness, launch status, and metrics are derived or
  author-recorded server-side; client totals and AI output can change
  none of them. Metrics are always labeled manual entries.

## Commerce boundaries (Phase 8)

- The webhook inlet (`/api/webhooks/whop`) verifies the official
  Standard Webhooks signature over the raw body before any parsing;
  invalid signatures are 401 with nothing stored and nothing leaked.
- Event ingestion is idempotent (`(provider, provider_event_id)`
  unique) and order-independent; entitlement grants upsert on
  `(user, key)` so no replay pattern can double-grant.
- Product recognition is by provider product id only — never name,
  price, or slug.
- Identity matching is verified-email-only and single-candidate-only;
  purchase claims run in a transaction with a guarded NULL→id update
  (one winner under concurrency); claim failures are uniform
  not-founds that never expose other buyers' data.
- Access decisions read the local `entitlements` table exclusively;
  gating is centralized in `requireEntitlement` behind the explicit
  `COMMERCE_GATING` switch; checkout redirects and query parameters
  grant nothing.
- Admin authorization is server-side (`ADMIN_CLERK_USER_IDS`); every
  admin action requires a reason and writes an append-only audit row.
- Stored provider data is minimized structurally: webhook payloads are
  zod-whitelisted before persistence — card metadata, addresses, risk
  signals, license keys, and secrets never reach the database. Error
  logging remains name-only.
- No refund, dispute, or revocation path deletes user content.

Full review: docs/commerce-security.md.
