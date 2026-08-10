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
  constraints, and foreign keys.
- `navigation.test.tsx` — navigation config integrity, footer link
  rendering, and the six Resource Vault definitions.
- `progress.test.ts` — the progress model: section weights sum to 100, blank
  chapters do not inflate progress, required-field logic, and the guarantee
  that a finished plan never reports 100% overall project progress.
- `writing-plan.test.ts` — schedule arithmetic: writing days, weekly output,
  calendar fit, the suggested daily goal when a window is too short, date
  maths, and chapter word-count comparison.
- `validations.test.ts` — Zod rules including cross-field writing-plan
  constraints and the discriminated autosave payload (a step cannot write
  another section's fields).
- `copy-title.test.ts` — duplication titles ("Copy" → "Copy 2" → "Copy 3")
  and length clamping.
- `ownership.test.ts` — runs the real query builders through Drizzle's proxy
  driver and asserts on the **generated SQL**, so a dropped `user_id`
  predicate fails the suite.
- `planning-a11y.test.tsx` — rendering tests for label/description/error
  wiring, the error summary, save-status live region, dynamic list fields,
  and the wizard step navigator.
- `autosave.test.ts` — the autosave promise queue: overlapping saves never
  race, unmount flushes pending work.

Phase 3 AI coverage (all of it runs against the **mock provider** — the
default suite makes no real Anthropic API calls):

- `ai-env.test.ts` — AI env validation: key required only for the real
  provider, defaults, numeric bounds, no value echoing.
- `ai-safety.test.ts` — prompt sanitization: control characters, delimiter
  break-out attempts, truncation, hostile labels, and the injection
  guardrail's guarantees.
- `ai-prompts.test.ts` — versioned templates: user content never reaches
  the system prompt, every answer sits in a delimited data block, hostile
  "ignore previous instructions" text stays inert, chapter regeneration
  marks exactly one chapter.
- `ai-provider.test.ts` — mock provider outputs validated against the
  exact production schemas (schema drift fails here), plus the error-code →
  safe-message mapping.
- `ai-generation-service.test.ts` — the generation gateway's bookkeeping:
  pending→succeeded transitions, duplicate-pending → 409 semantics, usage
  slot release on provider failure, provider messages never persisted.
- `ai-usage.test.ts` — guarded atomic increment SQL, per-user override vs
  configured default, UTC period boundaries, remaining-floor behaviour.
- `ai-ownership.test.ts` — every `lib/db/ai.ts` read carries `user_id` in
  its generated SQL (proxy driver).
- `ai-progress.test.ts` — AI progress points, the ≈45% approved-outline
  landmark, and caps.
- `db-driver.test.ts` — asserts the configured database client can open
  interactive transactions. This exists because the HTTP driver silently
  could not, and nothing else in the suite noticed (see below).

Test data comes from `tests/unit/factories.ts` — synthetic fixtures only, no
production accounts.

## Integration tests (real PostgreSQL)

```bash
TEST_DATABASE_URL="postgresql://user@host:5432/dbname" npm run test
```

`tests/integration/` runs the actual query helpers against a real database, so
ownership scoping, cascade deletes, array round-trips, and unique constraints
are verified by PostgreSQL itself rather than by a stub. The suite **skips
cleanly when `TEST_DATABASE_URL` is unset**, so the default `npm run test` needs
no database.

`ai.integration.test.ts` additionally proves the Phase 3 invariants on real
PostgreSQL: the duplicate-pending unique index, an 8-way concurrency race
that admits exactly the monthly limit, append-only outline versioning with
the `is_current` flag, three racing positioning accepts leaving exactly one
accepted, the refusal to rewrite a version history points at, reaping an
abandoned generation, and cross-user isolation of every AI table.

Point it at a disposable database with the migrations already applied:

```bash
createdb pageturner_test
DATABASE_URL="postgresql://...pageturner_test" npm run db:migrate
TEST_DATABASE_URL="postgresql://...pageturner_test" npm run test
```

The suite creates its own users and cleans up after itself.

### A gap worth remembering

The integration suite connects with `node-postgres`, while production uses
Neon's driver. That difference once hid a production-breaking bug: the app
was configured with Neon's **HTTP** driver, which rejects every
transaction, so project creation, chapter-plan saves, planning completion,
and outline versioning all failed in production while the tests — running
on a driver that _does_ support transactions — passed. `db-driver.test.ts`
now pins the property that mattered.

Concurrency invariants are only meaningful against a real database. The
racing-accepts test above caught a first attempt at that fix which looked
correct but wasn't: each concurrent statement read its own snapshot, in
which no row was accepted yet, so a narrowly-filtered UPDATE left three
rows accepted. Prefer proving these here over reasoning about them.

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
- `planning.spec.ts` — every Phase 2 planning route redirects a signed-out
  visitor to sign-in (runs unconditionally), plus the full authenticated
  journey (gated, below): create a project, complete Book Vision, blocked
  progress on missing required fields, leave-and-resume, writing-plan
  validation, chapter reordering, summary, duplication, deletion
  confirmation, and the cross-user access check.
- `ai.spec.ts` — all six Phase 3 routes redirect signed-out visitors and
  all four generation endpoints return 401 without a session (runs
  unconditionally); plus the gated authenticated journeys: generate/accept/
  regenerate positioning, generate and select titles, custom titles,
  outline generation, autosaved edits surviving reload, chapter
  add/reorder/remove, review and approval, edit-after-approval returning to
  draft, version restore, generation history, and the usage page.
  Authenticated AI runs additionally require `AI_PROVIDER=mock` so no real
  Anthropic calls are made.

- `manuscript.spec.ts` — the seven Phase 4 routes redirect signed-out
  visitors, all five chapter/section generation endpoints return 401
  without a session, and an unauthenticated response is checked not to
  leak a stack trace, connection string, or provider name (runs
  unconditionally). These are the tests guarding the worst regression the
  phase could have: an endpoint that spends an author's AI allowance, or
  exposes their unpublished book, reachable without a session.

### Authenticated mode (optional)

The authenticated specs are skipped unless `E2E_CLERK_USER_EMAIL` /
`E2E_CLERK_USER_PASSWORD` are set. Enabling them requires a Clerk **test
instance**, the `@clerk/testing` package to automate sign-in, and a
`DATABASE_URL` pointing at a disposable database. Wire that up when test
credentials exist — the specs themselves are already written.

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

## Every regression test is checked against the bug it describes

A test that passes on first run has proved nothing yet. Before a suite in
Phase 3 or Phase 4 was trusted, the bug it was written for was
deliberately reintroduced and the suite re-run:

| Bug reintroduced                              | Tests that failed                                |
| --------------------------------------------- | ------------------------------------------------ |
| Sanitizer allow-list disabled                 | 2 (javascript: URL, onerror handler)             |
| Chapter version check removed                 | 2 (stale save, simultaneous saves)               |
| Version N snapshots the _old_ text            | 3 (version semantics, restore, concurrent saves) |
| Chapter title leaked into the system prompt   | 1 (user content in system prompt)                |
| `locateSelection` accepts anything            | 1 (selection not in chapter)                     |
| `target_id` dropped from the audit insert     | 2 (audit row, concurrent chapters)               |
| Stale write swallowed instead of failing      | 2 (edit preserved, slot refunded)                |
| Manuscript API routes removed from middleware | 6 (all endpoint 401s)                            |

Phase 5 added:

| Bug reintroduced                                          | Tests that failed       |
| --------------------------------------------------------- | ----------------------- |
| Empty cover-brief sections filled with plausible text     | 4                       |
| Foreign chapter id falls back to the whole book           | 1                       |
| Review scope recorded as every chapter, not what was sent | 1 (after strengthening) |
| `buildStorageKey` allowed a dot run                       | 1                       |
| pdfkit given an explicit `Author: undefined`              | 1                       |

This caught two vacuous tests in Phase 3 that passed against the buggy
implementation, and in Phase 5 caught one **weak** test: the
review-scope break initially slipped through because the scoped-run test
only asserted on the returned figure, not on the stored `chapter_scope`.
The test was strengthened until the break failed. It is cheap and worth
doing every time.

## A gap worth remembering

Integration tests connect through `node-postgres`, while production uses
the Neon serverless driver. Phase 3 shipped a broken `db.transaction`
because the two support different features and the tests exercised the
one that worked. The lesson generalizes: a test double that is _more_
capable than production hides exactly the bugs worth finding. Where a
behaviour depends on the driver rather than on SQL, assert on the driver
itself — `tests/unit/db-driver.test.ts` does.

## Phase 5 suites

| File                                                 | Covers                                           |
| ---------------------------------------------------- | ------------------------------------------------ |
| `tests/unit/manuscript-assembly.test.ts`             | The canonical document, TOC, and checksums       |
| `tests/unit/deterministic-checks.test.ts`            | Placeholder, repetition, and length checks       |
| `tests/unit/review-batching.test.ts`                 | Batch planning and the never-drop-a-chapter rule |
| `tests/unit/exports-renderers.test.ts`               | Real DOCX and PDF bytes                          |
| `tests/unit/export-file-naming.test.ts`              | Slugs, reserved names, and traversal             |
| `tests/unit/editing-progress.test.ts`                | The 10-point editing stage                       |
| `tests/unit/cover-brief.test.ts`                     | The brief invents nothing                        |
| `tests/integration/exports.integration.test.ts`      | The pipeline against real PostgreSQL             |
| `tests/integration/find-replace.integration.test.ts` | Preview, confirm, and recoverability             |
| `tests/integration/review.integration.test.ts`       | The review runtime and its coverage honesty      |
| `tests/e2e/editing.spec.ts`                          | 40 flows over the ten routes and two endpoints   |

The generated files are also verified with tools outside the app —
`file(1)`, Python `zipfile` walking the DOCX parts, and a structural PDF
parse checking the xref, the page count, and the absence of `/FontFile`.
A renderer test that only asserts on the renderer's own output cannot
tell you the file opens.

## Phase 6 suites

`tests/unit/publishing.test.ts` (readiness model, estimator, description
validation, checklist definitions, requirement seeds),
`tests/integration/publishing.integration.test.ts` (profile lifecycle,
ownership, format-aware seeding, skipped-never-counts, derived
readiness — real PostgreSQL), `tests/e2e/publishing.spec.ts` (19 flows:
every route and AI tool refuses anonymous callers without leaking).
Break-tested: skipped-as-complete and listing-verification-for-upload
were each reintroduced and caught.

A later Bugbot remediation round on the same phase added:
`tests/integration/publishing-remediation.integration.test.ts`
(checklist completion scoped to selected formats across five scenarios,
hardcover excluded from ISBN readiness, `readyForUpload` reflecting open
blocking manuscript findings on every `derivePublishingState` call
path — real PostgreSQL), and
`tests/integration/publishing-actions-and-ai-route.integration.test.ts`
(the metadata concurrency token refreshing after a save, the publishing
AI route's typed 404/400 for missing resources, and AI-generated
descriptions sanitized to parity with a manual save — real Postgres,
Clerk's `auth()` mocked to a fixture user, `AI_PROVIDER=mock`). Also
`tests/unit/metadata-form.test.tsx` (the metadata page's first-visit,
no-row render; the form adopting a fresh concurrency token after save).
Every fix was break-tested: each regression test was confirmed to fail
when its corresponding defect was temporarily reintroduced.

## Phase 7 suites

`tests/unit/launch.test.ts` (48 tests: weights sum to 100,
applicable-weight rescaling for email-only/social-only/minimal
journeys, ready-to-launch rules, next-action blocker priority, template
gating per launch type, deterministic time-zone due dates,
review-request and subject-line checks, seven-email and 30-prompt
template honesty, launch mock fixtures validating against their Zod
schemas with no fabricated momentum, progress clamping).
`tests/integration/launch.integration.test.ts` (profile idempotency and
ownership, exact 30-day due dates from the launch date and zone,
duplicate-prevention, plan switching that preserves completed work and
reversibly outdates removed tasks, email-only completion without social
tasks, skipped-required behavior, blocking-finding gating on every call
path, derived overdue, the final 10 points — real PostgreSQL).
`tests/integration/launch-actions-and-ai-route.integration.test.ts`
(strategy concurrency-token lifecycle, unsafe-URL rejection, seeded
seven-email campaigns, versioned sanitized saves, **adversarial AI
output sanitized by the same shared allow-list**, AI drafts persisting
unapproved, deterministic subject-line flags on AI options, genuinely
platform-distinct social drafts, honest-review flags plus the honesty
acknowledgment gate, manual-only metrics, the retrospective refusing to
summarize nothing, cross-user denial — real Postgres, Clerk mocked,
`AI_PROVIDER=mock`). `tests/e2e/launch.spec.ts` (all 17 launch routes
and 3 resource routes redirect signed-out visitors; the AI endpoint
refuses every tool without leaking).

Break-tested (defect reintroduced, guarding test confirmed failing,
change reverted): irrelevant channel tasks blocking completion, skipped
required tasks counting complete, AI drafts auto-approved, timeline
duplication, completed tasks lost in regeneration, positive-review
wording unflagged, client-supplied completion trusted (clamp removed),
concurrency token not refreshed, AI HTML bypassing the sanitizer,
cross-user campaign access, 100% before journey completion, and
next-action ignoring blocking findings. The applicability fixture in
the integration suite re-implements the channel filter independently so
a broken production filter cannot pass self-consistently.

## Phase 8 — commerce and entitlements

`tests/unit/commerce.test.ts` (29): Whop mapper (minor units, email
normalization, payload-driven status mapping, nine→six membership
collapse, recurring detection, affiliate-identifier capture), payload
REDACTION proven by schema parsing (card/address/risk/license fields
stripped), mock-provider signature enforcement (valid/missing/tampered/
wrong-secret), commerce env defaults and graceful missing-key behavior,
admin id parsing, sandbox/production base-URL selection, REAL Standard
Webhooks HMAC verification against the official SDK (signed envelope
accepted + normalized, tampered body rejected, unknown types →
kind:unknown with no payload retained), and stored-event
renormalization for admin retry.

`tests/integration/commerce.integration.test.ts` (21, real Postgres):
founder mapping identity, verified payment grants once, duplicate
deliveries idempotent AND clean (no constraint-crash idempotency),
distinct redeliveries never double-grant, out-of-order safety (stale
pending cannot downgrade; membership-before-payment), unknown events
ignored, unknown products grant nothing (same name/price impostor),
unmatched buyers stay claimable, unverified emails never match,
multi-account conflicts park for review, the claim flow (stranger
denied opaquely, concurrent claims one winner, second claimant denied),
full refund revokes while the author's project survives, partial refund
flags for review without revoking, dispute suspend → restore-on-won,
recurring membership grant/expiry with paid-through sync while Founder
stays untouched, one-time membership deactivation never revokes,
provider-neutral entitlement reads, gating on/off with redirect, and
reconciliation (missing purchase created, entitlement repaired,
repeatable with zero duplicates under any id).

`tests/integration/commerce-actions-and-route.integration.test.ts`
(10): the deployed webhook route (signed 200 / invalid 401 storing
nothing / missing signature 401 / signed garbage 400 / duplicate 200 /
unknown 200, all without any user session), the claim action
(signed-out, intruder with opaque error, unverified, verified success),
admin actions (non-admin refusals incl. reconciliation and event
listing, reason length enforced, grant/revoke audited with reasons,
failed-event retry), and the AI allowance (default → entitlement →
override precedence, additive credits, expired credits ignored, always
finite).

`tests/e2e/commerce.spec.ts` (18, hermetic): 8 protected commerce/admin
routes redirect signed-out; the purchase-complete page renders
signed-out, and `?paid=true&success=true` cannot fake a paid state; the
pricing page never renders a broken checkout link; the webhook endpoint
is reachable without a session yet refuses unsigned calls, leaks
nothing on garbage, and rejects GET; the health endpoint reports
booleans only (no secret patterns); mobile purchase-complete and
account-purchases behave at phone width; the purchase-complete primary
action is keyboard-reachable. Signed-in commerce journeys (Founder user
entering the app, claim with a live session, admin dashboard as a real
admin) remain credential-gated alongside the existing Clerk-gated
specs.

### Phase 8 break tests (all reintroduced → observed failing → reverted)

1. Webhook signature check removed → signature tests fail.
2. Duplicate-event short-circuit removed → idempotency test fails; and
   idempotent grant upsert removed → clean-redelivery test fails (the
   test was strengthened to require processed-status redeliveries, so
   constraint-crash "idempotency" cannot pass).
3. Purchase-complete page trusts `?paid=true` → e2e fake-paid test
   fails.
4. Claim email-ownership check removed → stranger-claim test fails.
5. Product recognition falls back to price → unknown-product test
   fails.
6. Verified-email requirement removed → unverified-match test fails.
7. Refund processor deletes the user's projects → content-preservation
   test fails.
8. Admin guard removed from the grant action → non-admin test fails.
9. Entitlement check queries the Whop provider → provider-neutrality
   test fails.
10. Commerce env validated eagerly (missing key throws) → graceful
    -degradation tests fail.
11. Reconciliation blind-inserts instead of upserting → repeatability
    test fails (strengthened to count purchases under ANY id).
12. Founder entitlement treated as expiring (null ends_at = expired) →
    founder grant test fails.
13. Every refund treated as full → partial-refund review test fails.
14. Unknown webhook types claimed as processed → ignored-status test
    fails.
15. Signature-rejection response includes the webhook secret → exact
    -body assertions fail.

### Legacy migration dry-run

`npm run migrate:legacy` (no flags) against a database with users
prints the candidate list and exits without writing; verified manually
against the disposable test database during Phase 8 final verification
(output recorded in the PR). `--confirm` applies grants with audit
rows.
