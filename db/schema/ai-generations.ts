import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { projects } from "./projects";
import { users } from "./users";

export const generationKindEnum = pgEnum("generation_kind", [
  "positioning",
  "titles",
  "outline",
  "outline-chapter",
  // Phase 4: chapter writing. Kinds are fine-grained on purpose — the
  // usage page groups them into small edits, sections, and full chapters,
  // which is only possible if the audit row records which one ran.
  "chapter-draft-generation",
  "chapter-section-generation",
  "chapter-introduction-generation",
  "chapter-conclusion-generation",
  "chapter-transition-generation",
  "chapter-summary-generation",
  // Phase 4: AI edits applied to a selection the author highlighted.
  "rewrite-selection",
  "expand-selection",
  "shorten-selection",
  "simplify-selection",
  "strengthen-selection",
  "tone-adjustment",
  "clarity-improvement",
  "grammar-improvement",
  // Phase 5: manuscript review and the chapter digests a cross-chapter
  // pass reads instead of the whole book.
  "manuscript-review",
  "chapter-digest",
  // Phase 6: publishing preparation.
  "book-description-generation",
  "book-description-revision",
  "keyword-ideation",
  "category-directions",
  "metadata-review",
  "readiness-summary",
  // Phase 7: launch planning and marketing.
  "launch-strategy",
  "launch-email-campaign",
  "launch-email-message",
  "launch-email-revision",
  "launch-subject-lines",
  "launch-social-campaign",
  "launch-social-post",
  "launch-platform-adaptation",
  "launch-cover-reveal",
  "launch-outreach",
  "launch-review-request",
  "launch-retrospective",
]);

export const generationStatusEnum = pgEnum("generation_status", [
  "pending",
  "succeeded",
  "failed",
]);

/**
 * One row per AI generation request — the audit trail behind the history
 * page and the usage meter.
 *
 * Deliberately metadata-only: prompts and outputs are NOT stored here.
 * Results live in their feature tables (positioning_recommendations,
 * title_options, outlines); keeping private book content out of the audit
 * log means reading history never exposes manuscript material.
 */
export const aiGenerations = pgTable(
  "ai_generations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: generationKindEnum("kind").notNull(),
    /**
     * What within the project this generation is about — a chapter id, a
     * section id. Null for project-wide kinds (positioning, titles, the
     * whole outline), which is what the duplicate-request index below
     * keys off.
     *
     * Deliberately *not* a foreign key: generations outlive the rows they
     * produced, and an audit trail that disappears when a chapter is
     * deleted is not an audit trail.
     */
    targetId: uuid("target_id"),
    status: generationStatusEnum("status").notNull().default("pending"),
    /** Version of the prompt template used, e.g. "positioning-v1". */
    promptVersion: text("prompt_version").notNull(),
    /** Provider name ("anthropic" | "mock"). */
    provider: text("provider"),
    /** Model identifier reported by the provider. */
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    /** Our internal error code when status = failed. Never a raw provider message. */
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("ai_generations_user_created_idx").on(table.userId, table.createdAt),
    index("ai_generations_project_created_idx").on(table.projectId, table.createdAt),
    index("ai_generations_target_idx").on(table.targetId, table.createdAt),
    // Duplicate-submission guard: at most one in-flight generation per
    // (project, kind, target). Enforced by the database, not just the UI.
    //
    // The coalesce matters. A plain three-column index would not constrain
    // project-wide kinds at all, because NULL never conflicts with NULL in
    // a unique index — Phase 3's guard would quietly stop working. Folding
    // a null target down to the project id keeps those kinds locked exactly
    // as before, while letting two *different* chapters draft at once
    // instead of queueing a whole book behind one request.
    uniqueIndex("ai_generations_pending_unique")
      .on(table.projectId, table.kind, sql`coalesce(${table.targetId}, ${table.projectId})`)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export type AiGeneration = typeof aiGenerations.$inferSelect;
export type NewAiGeneration = typeof aiGenerations.$inferInsert;
