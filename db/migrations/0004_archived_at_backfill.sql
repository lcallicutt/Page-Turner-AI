-- Data-only migration.
--
-- Migration 0001 introduced `projects.archived_at` and Phase 2 made it the
-- source of truth for whether a project is archived (`status` is no longer
-- changed by archiving). Projects archived before that change still carry
-- `status = 'archived'` with a NULL `archived_at`, so they would read as
-- active and reappear in the project list.
--
-- This runs as its own migration rather than as an edit to 0001: any
-- database that already applied 0001 will never re-run it, so a backfill
-- added there would silently skip exactly the rows that need it.
UPDATE "projects"
SET "archived_at" = now()
WHERE "status" = 'archived' AND "archived_at" IS NULL;
