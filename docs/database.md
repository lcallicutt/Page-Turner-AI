# Database

Neon PostgreSQL accessed through Drizzle ORM (`drizzle-orm/neon-http`).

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

| Column          | Type                  | Notes                                                                                                                                       |
| --------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | uuid PK               |                                                                                                                                             |
| `project_id`    | uuid FK → projects.id | cascade delete, indexed                                                                                                                     |
| `user_id`       | uuid FK → users.id    | cascade delete                                                                                                                              |
| `activity_type` | enum `activity_type`  | project_created / planning_step_completed / planning_completed / project_renamed / project_duplicated / project_archived / project_restored |
| `description`   | text                  | not null                                                                                                                                    |
| `metadata`      | jsonb                 | nullable; identifiers only                                                                                                                  |
| `created_at`    | timestamptz           |                                                                                                                                             |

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

## Deliberately deferred

Full chapter drafts, chapter versions, exports, payments, and AI
generation-history tables arrive in later phases alongside the features that
use them.
