# Phase 7 Entry Audit — Launch Planning and Marketing Resources

Recorded before any Phase 7 code was written, on branch
`feature/phase-7-launch-planning`, based on merge commit `0ded433`
(PR #8, Phase 6 → develop).

## Baseline verification

Run on the starting commit with a disposable PostgreSQL 16 database
migrated through the full 0000–0010 chain.

| Check                       | Result                                       |
| --------------------------- | -------------------------------------------- |
| `npm run format:check`      | Pass                                         |
| `npm run lint`              | Pass (0 problems)                            |
| `npm run typecheck`         | Pass                                         |
| `npm run test` (against PG) | 43 files, **649 tests passed**, 0 failed     |
| `npm run test:e2e`          | **89 passed, 29 skipped** (credential-gated) |
| `npm run build`             | Pass (Turbopack, 18 static pages)            |
| Migration count             | **11** (`0000` … `0010`)                     |
| Table count                 | **43** across 42 schema files                |
| Preexisting failures        | None                                         |

The 29 Playwright skips are the signed-in journeys gated on
`E2E_CLERK_USER_EMAIL` / `E2E_CLERK_USER_PASSWORD` (documented in
`docs/testing.md`); everything hermetic passes.

## Existing features Phase 7 will reuse

- **Auth and ownership** — `requireAuth()` + `getCurrentUserId()`
  (`lib/auth/current-user.ts`), ownership as a WHERE-clause predicate via
  `findOwnedProject`. The publishing page guard
  (`lib/publishing/page-guard.ts`) is the model for a
  `lib/launch/page-guard.ts`: another user's resource 404s identically to
  a missing one.
- **ActionResult pattern** — `lib/actions/action-result.ts`
  (`success`/`failure`/`fromZodError`/`logSafely`, name-only error
  logging). Every launch action follows the established 7-step shape used
  throughout `lib/actions/publishing.ts`.
- **AI generation gateway** — `runStructuredGeneration`
  (`lib/ai/generation-service.ts`) and `handleGeneration` /
  `generationFailure` (`app/api/projects/[projectId]/ai/shared.ts`),
  including the "terminal box" pattern for typed 404/400 responses.
- **AI provider abstraction** — `getAiProvider()` selects
  anthropic/mock via `AI_PROVIDER`; the mock provider's
  `MOCK_OUTPUTS: Record<GenerationKind, unknown>` is exhaustive, so new
  kinds are a compile error until fixtures exist.
- **Usage tracking** — `GENERATION_WEIGHTS`
  (`satisfies Record<GenerationKind, string>`) buckets kinds;
  `getUsageBreakdown` feeds the usage page. Phase 7 adds a `"launch"`
  bucket and a "Launch tools" row.
- **Rich-text sanitizer** — `sanitizeRichText` / `richTextToPlainText` /
  `countWords` (`lib/manuscript/rich-text.ts`) is the single allow-list
  sanitizer (`p,h2,h3,blockquote,ul,ol,li,strong,em,br`, no attributes).
  Every launch write path that stores HTML routes through it, AI output
  included.
- **External URL validation** — `externalUrlSchema`
  (`lib/validations/publishing.ts`): https-only, bounded, no embedded
  credentials. Launch URLs (sales page, checkout, retailer, evidence)
  reuse it.
- **Concurrency token pattern** — the metadata-form pattern: the client
  posts `baseUpdatedAt`, the action rejects stale writes, returns the
  fresh token, and the client adopts it immediately so a second save in
  one session succeeds while genuine cross-session conflicts still fail.
- **Autosave** — `hooks/use-autosave.ts` (debounced, promise-queued) for
  prose-like editors; explicit save + token for structured records.
- **Publishing readiness** — `derivePublishingState` returns
  `blockingFindingsCount` unconditionally; `nextPublishingAction` accepts
  it so blockers pre-empt downstream steps. The launch next-action logic
  composes on top of these same signals.
- **E2E harness** — `E2E_TESTING=1` middleware swap plus the
  localhost-only fixture; hermetic specs need no credentials.

## Current project-progress behavior

`lib/planning/progress.ts` defines the overall model; the last 10 points
are already reserved:

```
PLANNING_SHARE_OF_PROJECT = 0.2   (20)
POSITIONING_POINTS        = 5
TITLE_POINTS              = 5
OUTLINE_APPROVED_POINTS   = 15
CHAPTER_WRITING_POINTS    = 30
EDITING_POINTS            = 10
PUBLISHING_POINTS         = 5
LAUNCH_POINTS             = 10    (exported, never consumed — max today is 90)
```

`syncProjectProgress` (`lib/db/progress.ts`) is the single write path for
`projects.progressPercentage`; it derives every stage server-side (client
totals are never trusted) and multiplies each completion fraction by its
points in `calculateAiPoints`. Phase 7 wires `launchCompletion` (from a
new `deriveLaunchState`) into that same computation — the established
extension point, requiring no redesign.

## Existing Resource Vault entries

`lib/resources.ts` — six entries. #1 (Planning Workbook) and #2 (Cover
Brief) and #4 (KDP Checklist) are `available`; **#3
(`ebook-launch-checklist`), #5 (`email-launch-swipe-file`), and #6
(`social-media-launch-pack`) are `coming_soon` with no `href`** — exactly
the three Phase 7 activates. Resource pages follow the pattern of
`app/dashboard/resources/kdp-checklist/page.tsx`: an authenticated
overview plus a per-project entry point into the interactive workspace.

## Existing AI generation kinds

26 kinds in `lib/ai/types.ts` (`GENERATION_KINDS`), mirrored by
`generationKindEnum` in `db/schema/ai-generations.ts`. Adding kinds
requires: the const array, the pgEnum, an `ALTER TYPE … ADD VALUE`
migration (the `0010` migration is the template), a
`GENERATION_WEIGHTS` bucket, a prompt version, a Zod output schema, and a
mock fixture. Prompt versioning follows
`PUBLISHING_PROMPT_VERSIONS` (`lib/ai/prompts/publishing.ts`) with
`joinBlocks` / `userDataBlock` / `INJECTION_GUARDRAIL` separation of
system rules from untrusted author data.

## Existing activity-event patterns

`activityTypeEnum` (`db/schema/project-activities.ts`, 57 values, grouped
by phase) + a mirrored `ActivityType` union in
`lib/manuscript/service.ts`. `recordManuscriptActivity` carries titles
and counts only — never prose, contacts, or private notes. Phase 7
appends launch activity types to both plus an enum migration.

## Existing publishing dates and status fields

`publishing_profiles` already stores `plannedPublishDate`,
`actualPublishDate`, `liveListingUrl`, `publishingStatus`
(`…, uploaded, in_review, live, …`), and `listing_verifications` records
the human verification. Launch readiness reads these rather than
duplicating them: "book live" and "listing verified" remain Phase 6
facts; the launch profile stores launch-specific dates only.
`publishing_events` (append-only, 15 event types) is the model for
`launch_events`.

## Partial launch-related implementation already present

Placeholders only — no launch tables, routes, or actions exist:

- `LAUNCH_POINTS = 10` exported and unused (`lib/planning/progress.ts`)
- Resources #3/#5/#6 declared `coming_soon` (`lib/resources.ts`)
- `projectStatusEnum` already includes `"launched"` (never set by code)
- Marketing/dashboard copy references launch resources

## Schema or architectural gaps Phase 7 must fill

1. No launch tables (13 planned — see implementation order).
2. No `"launch"` usage bucket or launch generation kinds.
3. No launch activity types.
4. No generic project page guard — Phase 7 adds `lib/launch/page-guard.ts`
   mirroring the publishing one (no refactor of existing pages).
5. `LAUNCH_POINTS` unconsumed — `deriveLaunchState` +
   `calculateLaunchCompletion` close the loop to 100%.
6. `externalUrlSchema` lives in the publishing validations module;
   Phase 7 imports it rather than duplicating (documented, not hoisted,
   to keep the diff additive).

## Planned Phase 7 implementation order

1. **Entry audit** (this document).
2. **Schema + migration** — 13 tables (`launch_profiles`, `launch_tasks`,
   `launch_milestones`, `launch_assets`, `email_campaigns`,
   `email_messages`, `social_campaigns`, `social_posts`,
   `launch_contacts`, `outreach_messages`, `review_request_workflows`,
   `launch_metrics`, `launch_retrospectives`, `launch_events`), enum
   additions for generation kinds and activity types. Timeline templates
   are **versioned in code** (like `checklist-definitions.ts` /
   `requirement-seeds.ts`), not a table: they are reviewed like code,
   carry a `templateVersion`, and seed rows into `launch_tasks` — the
   same decision Phase 6 made for its checklist, documented in
   `docs/launch-timelines.md`.
3. **Services** — `lib/launch/`: timeline templates, launch service
   (profile lifecycle, deterministic timeline initialization/regeneration,
   `deriveLaunchState`), readiness weights, next-action, page guard.
4. **Validations + actions + AI route** — `lib/validations/launch.ts`,
   `lib/actions/launch.ts`, `app/api/projects/[projectId]/ai/launch`.
5. **AI prompts/schemas/mocks** — versioned prompts, Zod schemas, mock
   fixtures exercising risk flags and missing-data warnings.
6. **UI** — 17 launch routes, launch nav, 3 Resource Vault pages,
   dashboard/journey/progress updates.
7. **Progress to 100%** — strategy-aware launch completion feeding
   `LAUNCH_POINTS`; `docs/progress-model.md` update.
8. **Tests** — unit, integration (real PostgreSQL), Playwright; break
   tests for the twelve required defects.
9. **Docs, migration both-path verification, final baseline, PR.**

Phase 1–6 functionality is not rebuilt; every reuse point above is
imported, not copied.
