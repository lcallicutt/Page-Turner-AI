# Database

Neon PostgreSQL accessed through Drizzle ORM (`drizzle-orm/neon-serverless`).

## Driver: WebSocket, not HTTP

`lib/db/index.ts` connects with Neon's **`Pool`** over a WebSocket, and this
is deliberate. Several flows wrap multiple statements in a transaction —
project creation, duplication, chapter-plan replacement, planning
completion, and outline versioning — and Neon's **HTTP** driver cannot open
one: `drizzle-orm/neon-http` throws `"No transactions support in neon-http
driver"` the moment `db.transaction` is called, so every one of those flows
fails at runtime.

Two consequences worth knowing:

- `DATABASE_URL` should point at Neon's **pooled** endpoint, so connection
  fan-out is owned by Neon's pooler rather than by each serverless
  instance. The client keeps a small pool (`max: 5`) per instance.
- The WebSocket constructor is supplied explicitly (`ws`), because
  `@neondatabase/serverless` has no fallback to a platform global and
  silently declines to connect when it is unset. That keeps correctness
  independent of the deployed Node version.

`tests/unit/db-driver.test.ts` guards this: it fails if the client is ever
switched back to a session that cannot transact.

## Setup

1. Create a project at [neon.tech](https://neon.tech).
2. Copy the **pooled** connection string into `DATABASE_URL` in `.env.local`.
3. Run the migrations: `npm run db:migrate`.

## Commands

| Command               | Purpose                                                           |
| --------------------- | ----------------------------------------------------------------- |
| `npm run db:generate` | Generate SQL migrations from `db/schema/` (offline, no DB needed) |
| `npm run db:migrate`  | Apply pending migrations to `DATABASE_URL`                        |
| `npm run db:studio`   | Open Drizzle Studio to browse data                                |

Migrations are committed in `db/migrations/` and applied in order. Never
edit an applied migration — generate a new one.

## Schema

### `users`

Local mirror of the Clerk identity. `clerk_user_id` is the unique external
reference; app tables join on the internal UUID `id`.

| Column                     | Type        | Notes                                  |
| -------------------------- | ----------- | -------------------------------------- |
| `id`                       | uuid PK     | `gen_random_uuid()`                    |
| `clerk_user_id`            | text        | **unique**, not null                   |
| `email`                    | text        | not null, indexed                      |
| `first_name`, `last_name`  | text        | nullable (Clerk profile may omit them) |
| `created_at`, `updated_at` | timestamptz | default `now()`                        |

### `projects`

One row per ebook project.

| Column                     | Type                  | Notes                                                                                                                |
| -------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `id`                       | uuid PK               |                                                                                                                      |
| `user_id`                  | uuid FK → users.id    | cascade delete, indexed                                                                                              |
| `title`                    | text                  | not null                                                                                                             |
| `internal_description`     | text                  | nullable, private note to the author                                                                                 |
| `book_type`                | enum `book_type`      | nonfiction-ebook / business-guide / how-to-guide / workbook / self-help / faith-based / memoir / lead-magnet / other |
| `status`                   | enum `project_status` | planning / outline / writing / editing / publishing / launched / archived                                            |
| `current_stage`            | enum `project_stage`  | book-vision / reader-avatar / positioning / writing-plan / chapter-plan / plan-summary                               |
| `progress_percentage`      | integer               | **overall** journey progress, 0–100 (see docs/progress-model.md)                                                     |
| `selected_title`           | text                  | nullable; the chosen cover title (Phase 3)                                                                           |
| `selected_subtitle`        | text                  | nullable                                                                                                             |
| `ai_stage`                 | enum `ai_stage`       | not-started / positioning / titles / outline / outline-approved; advances monotonically                              |
| `outline_status`           | enum `outline_status` | none / draft / approved                                                                                              |
| `outline_approved_at`      | timestamptz           | nullable                                                                                                             |
| `last_opened_at`           | timestamptz           | nullable                                                                                                             |
| `archived_at`              | timestamptz           | nullable; non-null means archived (soft delete)                                                                      |
| `created_at`, `updated_at` | timestamptz           |                                                                                                                      |

Indexes: `user_id`, and `(user_id, updated_at)` for the dashboard list.

### `book_plans`

The interactive planning workbook — exactly one row per project. Every answer
column is nullable because the wizard autosaves partial work; "required" is
enforced by Zod and the progress model, not by NOT NULL.

| Column                                                                                                    | Type                           | Section                                                               |
| --------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------- |
| `id`                                                                                                      | uuid PK                        |                                                                       |
| `project_id`                                                                                              | uuid FK → projects.id          | **unique**, cascade delete                                            |
| `user_id`                                                                                                 | uuid FK → users.id             | cascade delete                                                        |
| `why_writing`, `reader_transformation`, `primary_problem`, `desired_reader_action`, `personal_connection` | text                           | Book Vision                                                           |
| `reader_age_range`, `reader_occupation`                                                                   | text                           | Reader Avatar                                                         |
| `reader_experience_level`                                                                                 | enum `reader_experience_level` | beginner / some-experience / intermediate / advanced / mixed          |
| `reader_biggest_challenge`, `reader_desired_outcome`                                                      | text                           | Reader Avatar                                                         |
| `reader_common_objections`, `reader_fears`, `reader_motivations`                                          | text[]                         | Reader Avatar (dynamic lists)                                         |
| `unique_angle`, `competing_books`, `book_difference`, `core_book_promise`, `credibility_reason`           | text                           | Positioning                                                           |
| `target_word_count`, `daily_word_goal`, `weekly_writing_days`                                             | integer                        | Writing Plan                                                          |
| `planned_start_date`, `target_completion_date`                                                            | date                           | Writing Plan                                                          |
| `preferred_writing_time`                                                                                  | enum `preferred_writing_time`  | early-morning / morning / afternoon / evening / late-night / flexible |
| `planning_completed_at`                                                                                   | timestamptz                    | nullable                                                              |
| `created_at`, `updated_at`                                                                                | timestamptz                    |                                                                       |

List fields use Postgres `text[]` rather than JSON so the database enforces the
element type; Zod additionally bounds item count and length.

### `chapter_plan_items`

| Column                                          | Type                  | Notes                                  |
| ----------------------------------------------- | --------------------- | -------------------------------------- |
| `id`                                            | uuid PK               |                                        |
| `project_id`                                    | uuid FK → projects.id | cascade delete, indexed                |
| `user_id`                                       | uuid FK → users.id    | cascade delete                         |
| `chapter_number`                                | integer               | not null; always derived from position |
| `working_title`, `main_topic`, `reader_outcome` | text                  | nullable                               |
| `key_points`                                    | text[]                | nullable                               |
| `estimated_word_count`                          | integer               | nullable                               |
| `sort_order`                                    | integer               | not null                               |
| `created_at`, `updated_at`                      | timestamptz           |                                        |

Unique constraint on (`project_id`, `sort_order`). Saving the chapter plan
replaces the whole list in a transaction, so numbering stays consistent after
a reorder.

### `project_activities`

Lightweight feed for the dashboard's Recent Activity card.

| Column          | Type                  | Notes                                                                                                                                                                                                                    |
| --------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`            | uuid PK               |                                                                                                                                                                                                                          |
| `project_id`    | uuid FK → projects.id | cascade delete, indexed                                                                                                                                                                                                  |
| `user_id`       | uuid FK → users.id    | cascade delete                                                                                                                                                                                                           |
| `activity_type` | enum `activity_type`  | project lifecycle + planning values (Phase 2) plus positioning_generated / positioning_accepted / titles_generated / title_selected / outline_generated / outline_edited / outline_restored / outline_approved (Phase 3) |
| `description`   | text                  | not null                                                                                                                                                                                                                 |
| `metadata`      | jsonb                 | nullable; identifiers only                                                                                                                                                                                               |
| `created_at`    | timestamptz           |                                                                                                                                                                                                                          |

Indexed on (`user_id`, `created_at`). **Never stores planning prose** — titles
and step keys only.

### `user_access`

Entitlements and AI usage accounting; exactly one row per user.

| Column                     | Type                | Notes                       |
| -------------------------- | ------------------- | --------------------------- |
| `id`                       | uuid PK             |                             |
| `user_id`                  | uuid FK → users.id  | **unique**, cascade delete  |
| `access_level`             | enum `access_level` | free / founder              |
| `founder_status`           | boolean             | default false               |
| `ai_monthly_limit`         | integer             | default 0 (set on purchase) |
| `ai_usage_current_period`  | integer             | default 0                   |
| `access_started_at`        | timestamptz         | default `now()`             |
| `access_expires_at`        | timestamptz         | nullable (null = lifetime)  |
| `created_at`, `updated_at` | timestamptz         |                             |

### `resource_progress`

Per-user progress through Resource Vault items.

| Column                     | Type                   | Notes                                 |
| -------------------------- | ---------------------- | ------------------------------------- |
| `id`                       | uuid PK                |                                       |
| `user_id`                  | uuid FK → users.id     | cascade delete                        |
| `resource_key`             | text                   | e.g. `email-launch-swipe-file`        |
| `status`                   | enum `resource_status` | not_started / in_progress / completed |
| `completion_percentage`    | integer                | default 0                             |
| `completed_at`             | timestamptz            | nullable                              |
| `created_at`, `updated_at` | timestamptz            |                                       |

Unique constraint on (`user_id`, `resource_key`).

## Phase 3 AI tables

All Phase 3 tables carry a denormalized `user_id` (cascade delete) so every
ownership check is a single WHERE predicate, matching the Phase 2 pattern.

### `ai_generations`

Metadata-only audit trail — one row per AI request. **Never stores prompts
or outputs**; results live in their feature tables below.

| Column                          | Type                     | Notes                                            |
| ------------------------------- | ------------------------ | ------------------------------------------------ |
| `id`                            | uuid PK                  |                                                  |
| `user_id` / `project_id`        | uuid FK                  | cascade delete                                   |
| `kind`                          | enum `generation_kind`   | positioning / titles / outline / outline-chapter |
| `status`                        | enum `generation_status` | pending / succeeded / failed                     |
| `prompt_version`                | text                     | e.g. `positioning-v1`                            |
| `provider`, `model`             | text                     | e.g. `anthropic`, model id                       |
| `input_tokens`, `output_tokens` | integer                  | 0 until success                                  |
| `error_code`                    | text                     | our internal code only, never a provider message |
| `created_at`, `completed_at`    | timestamptz              |                                                  |

Indexes: (`user_id`, `created_at`), (`project_id`, `created_at`), and a
**partial unique index** on (`project_id`, `kind`) `WHERE status = 'pending'`
that suppresses duplicate in-flight requests at the database level.

### `ai_usage_periods`

One row per user per calendar month (UTC), created lazily; unique on
(`user_id`, `period_start`). `request_count` is incremented with a guarded
atomic UPDATE (see docs/usage-limits.md); `limit_at_period_start` snapshots
the limit for the history page.

### `positioning_recommendations`

Full structured recommendation as jsonb `content`, plus nullable
`generation_id` (FK, set null) and `accepted_at` — at most one accepted per
project, enforced by the accept action clearing previous acceptances.

### `title_options`

One row per generated option (`title`, `subtitle`, `style`, `rationale`,
`sort_order`, `generation_id`); `selected_at` marks the current choice,
which is also copied onto `projects.selected_title/selected_subtitle`.

### `outlines` and `outline_chapters`

Append-only outline versions: unique (`project_id`, `version`),
`is_current` flag, `source` enum (generated / edited / restored),
`restored_from_version`, and intro/conclusion text columns. Chapters hang
off `outline_id` (unique with `sort_order`) with `key_points text[]` and an
optional jsonb `sections` breakdown. Generate/restore append versions;
manual edits update a single "edited" working-copy version in place. See
docs/ai-architecture.md.

## Migrating from Phase 1

Migration `0001` replaces the `project_status` and `project_stage` enums.
Postgres cannot cast an old label to a new enum, so the migration first remaps
any legacy rows while the column is temporarily `text`:

| Legacy status | Becomes    | Legacy stage                                               | Becomes        |
| ------------- | ---------- | ---------------------------------------------------------- | -------------- |
| `draft`       | `planning` | `planning`                                                 | `book-vision`  |
| `in_progress` | `writing`  | `positioning`                                              | `positioning`  |
| `completed`   | `launched` | `titles` / `outline` / `writing` / `publishing` / `launch` | `plan-summary` |
| `archived`    | `archived` |                                                            |                |

This has been verified end to end against a real PostgreSQL 16 database seeded
with Phase 1 rows.

Phase 3's migrations (`0002` — AI tables and project columns, `0003` —
activity enum values, `0004` — `archived_at` backfill) were likewise
verified against a real PostgreSQL 16 database, including the
duplicate-pending unique index behaviour.

`0004` is data-only and exists because of the never-edit-an-applied-migration
rule: making `archived_at` the source of truth for archiving left projects
archived under the old rules with `status = 'archived'` and a NULL
`archived_at`. Backfilling them from inside `0001` would have been a no-op
on every database that had already run `0001` — precisely the databases
holding those rows — so the backfill is its own migration. Verified both
ways: on a fresh chain, and on a database seeded with a legacy archived row
that had already applied the original `0001`.

Phase 4's migration (`0005`) adds the eight manuscript tables, extends
three enums, and replaces the duplicate-pending unique index with a
target-aware one. It was verified against a real PostgreSQL 16 database
twice: on a fresh chain, and on a database already carrying Phase 1-3
data plus an in-flight generation.

The index swap deserves care. It became
`(project_id, kind, coalesce(target_id, project_id)) WHERE status = 'pending'`.
A plain three-column index would have silently stopped guarding the
Phase 3 kinds, because NULL never conflicts with NULL in a unique index;
folding a null target down to the project id preserves those exactly
while letting two different chapters draft concurrently. Six cases were
checked directly against the database: a second pending outline rejected,
a different project-wide kind allowed, two chapters allowed concurrently,
the same chapter twice rejected, and the same chapter allowed again once
the first finished.

Generating `0005` also required repairing `0004`'s snapshot. It had been
hand-written by copying `0003`'s snapshot verbatim, which left two files
claiming the same id and made drizzle-kit refuse to generate anything
further. Its `prevId` now points at `0003` and it carries an id of its own.

## Phase 4 manuscript tables

| Table                  | Holds                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `manuscripts`          | One writing workspace per project, stamped with the outline version that seeded it |
| `manuscript_chapters`  | The book text, its server-computed word count, and its concurrency token           |
| `chapter_briefs`       | What the author asked for — kept separate so it survives redrafting                |
| `chapter_sections`     | Normalized, because each is generated and counted on its own                       |
| `chapter_versions`     | Append-only snapshots; nothing updates or deletes a row                            |
| `writing_profiles`     | The voice every generation writes in                                               |
| `project_sources`      | The author's private research material                                             |
| `chapter_source_links` | Which sources a chapter is written from                                            |

Two conventions carry through all of them. Every table denormalizes
`project_id` and `user_id` so an ownership check is one WHERE predicate,
and every `word_count` column is written only by server code that
recomputed it from the stored content — a count sent by a browser is
never stored.

## Phase 5 editing and export tables

| Table                     | Holds                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------- |
| `manuscript_documents`    | A derived snapshot of one assembled book — provenance, not a second source of truth |
| `manuscript_findings`     | One thing worth the author's attention; advice, never an edit                       |
| `manuscript_review_runs`  | What a pass actually covered, including `chapter_scope` and `batch_count`           |
| `manuscript_style_sheets` | The book's house style, read by checks and by AI reviews alike                      |
| `front_matter_items`      | Title page, copyright, dedication, and the rest                                     |
| `back_matter_items`       | Bio, resources, next steps, review request                                          |
| `format_profiles`         | Typography and layout, applied to an assembled document by a renderer               |
| `export_jobs`             | One generated file, its checks, and the manuscript checksum it came from            |
| `export_validations`      | Every check run on an export — the passing ones too                                 |

Migrations `0006` (the nine tables and the `manuscripts` columns), `0007`
(Phase 5 activity types), `0008` (the `manuscript-review` and
`chapter-digest` generation kinds).

Three details worth knowing:

- **`manuscript_review_runs.chapter_scope` is a uuid array**, written
  from the chapters actually sent to a provider. It is what lets the UI
  say "read 8 of 12 chapters" instead of implying a full review.
- **Matter tables carry a unique index on `(manuscript_id, sort_order)`**,
  so reordering renumbers the whole list in one transaction rather than
  swapping two rows and tripping the constraint halfway.
- **Generated files are not stored in PostgreSQL.** `export_jobs` holds a
  `file_reference` into blob storage; see `docs/export-storage.md`.

## Phase 6 publishing tables

Twelve tables (migrations `0009`, `0010`): the publishing profile (one
per project), retailer metadata, append-only description versions,
keyword sets and candidates (no search-volume column by design),
category research records, pricing scenarios with stored assumptions and
a calculation version, ISBN decisions, global requirement references,
the format-aware checklist, the publishing event timeline, eyes-on
listing verifications, and Author Central tasks. No column anywhere may
hold a credential, tax ID, or bank detail.

## Phase 7 — launch planning (migration 0011)

Fourteen tables: `launch_profiles` (one per project), `launch_tasks`
(timeline + checklist, channel-gated, `outdated_template` instead of
deletion), `launch_milestones`, `launch_assets`, `email_campaigns` +
`email_messages` and `social_campaigns` + `social_posts` (versioned
content with `is_current`/`version_number`/`created_by`/
`generation_id`), `launch_contacts` + `outreach_messages` (recorded
consent basis; no scraped or bulk contacts), `review_request_workflows`
(`honesty_acknowledged`), `launch_metrics` (manual entries only),
`launch_retrospectives`, and append-only `launch_events`. The migration
also extends `generation_kind` (twelve launch kinds) and
`activity_type` (twenty-one launch activities). No column may hold a
platform credential, email-provider credential, or payment detail. See
docs/launch-architecture.md.

## Phase 8 — commerce and entitlements (migration 0012)

Eleven provider-neutral tables. `commerce_products` — the catalog and
mapping (`(provider, provider_product_id)` unique, `internal_key`
unique, `grants_entitlement_key`); recognition is by provider id only.
`commerce_customers` — buyer identities with normalized email and
audited match state. `commerce_purchases` — payments, unique on
`(provider, provider_payment_id)`, replay-safe rank-guarded status.
`commerce_memberships` — provider membership state (verbatim
`provider_status` kept for reconciliation). `commerce_events` — the
idempotency ledger: unique provider event id, SHA-256 payload hash,
REDACTED payload only (zod-whitelisted fields). `entitlements` — the
canonical access table, unique on `(clerk_user_id, entitlement_key)`,
plus the data-driven `entitlement_definitions` catalog.
`ai_credit_ledger` — append-only additive AI credits.
`commerce_reconciliation_runs`/`_items` and append-only
`commerce_audit_events` complete the operational surface. No column
anywhere may hold an API key, webhook secret, card/bank data, or tax
data — the webhook schemas strip them before persistence
(docs/privacy-data-minimization.md). See docs/commerce-architecture.md.
