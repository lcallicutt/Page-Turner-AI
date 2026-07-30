import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { manuscripts } from "./manuscripts";
import { projects } from "./projects";
import { users } from "./users";

/** What kind of pass a review run performed. */
export const reviewTypeEnum = pgEnum("review_type", [
  "deterministic-full",
  "developmental",
  "consistency",
  "repetition",
  "copyedit",
  "tone",
  "point-of-view",
  "reading-level",
  "clarity",
  "flow",
  "custom",
]);

/** Where a review run got to. */
export const reviewRunStatusEnum = pgEnum("review_run_status", [
  "running",
  "completed",
  "partial",
  "failed",
]);

/**
 * One pass over the manuscript, deterministic or AI.
 *
 * Exists mainly so the author can see *what was actually reviewed*. A
 * "full manuscript review" that quietly skipped four chapters because they
 * did not fit in a context window would be a lie; `chapter_scope` records
 * the chapters the run genuinely covered, and the UI shows it.
 *
 * `status = partial` is a first-class outcome: when one chapter's batch
 * fails, the findings from the others are still worth keeping.
 */
export const manuscriptReviewRuns = pgTable(
  "manuscript_review_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    manuscriptId: uuid("manuscript_id")
      .notNull()
      .references(() => manuscripts.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reviewType: reviewTypeEnum("review_type").notNull(),
    /** "anthropic" | "mock" | "deterministic". */
    provider: text("provider"),
    model: text("model"),
    promptVersion: text("prompt_version"),
    /** Chapter ids actually covered, so the UI never overstates coverage. */
    chapterScope: uuid("chapter_scope").array(),
    status: reviewRunStatusEnum("status").notNull().default("running"),
    findingCount: integer("finding_count").notNull().default(0),
    /** How many provider requests this run took — one per batch. */
    batchCount: integer("batch_count").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /** Our own message, never a provider or database string. */
    errorMessageSafe: text("error_message_safe"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("manuscript_review_runs_manuscript_idx").on(table.manuscriptId, table.createdAt),
    index("manuscript_review_runs_user_idx").on(table.userId),
  ],
);

export type ManuscriptReviewRun = typeof manuscriptReviewRuns.$inferSelect;
export type NewManuscriptReviewRun = typeof manuscriptReviewRuns.$inferInsert;
