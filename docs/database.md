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

## Schema (Phase 1)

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

| Column                     | Type                  | Notes                                                                     |
| -------------------------- | --------------------- | ------------------------------------------------------------------------- |
| `id`                       | uuid PK               |                                                                           |
| `user_id`                  | uuid FK → users.id    | cascade delete, indexed                                                   |
| `title`                    | text                  | not null                                                                  |
| `status`                   | enum `project_status` | draft / in_progress / completed / archived                                |
| `current_stage`            | enum `project_stage`  | planning / positioning / titles / outline / writing / publishing / launch |
| `progress_percentage`      | integer               | default 0                                                                 |
| `created_at`, `updated_at` | timestamptz           |                                                                           |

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

## Deliberately deferred

Book outlines, chapters, chapter versions, exports, payments, and
generation-history tables arrive in later phases alongside the features that
use them.
