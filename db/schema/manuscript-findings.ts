import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { aiGenerations } from "./ai-generations";
import { manuscriptChapters } from "./manuscript-chapters";
import { manuscripts } from "./manuscripts";
import { projects } from "./projects";
import { users } from "./users";

/** What a finding is about. */
export const findingTypeEnum = pgEnum("finding_type", [
  "unresolved-placeholder",
  "repeated-phrase",
  "repeated-concept",
  "inconsistent-term",
  "inconsistent-capitalization",
  "missing-transition",
  "weak-opening",
  "weak-conclusion",
  "missing-key-point",
  "chapter-length-warning",
  "reading-level-warning",
  "tone-inconsistency",
  "point-of-view-inconsistency",
  "possible-grammar-issue",
  "possible-clarity-issue",
  "possible-flow-issue",
  "unsupported-claim",
  "source-needed",
  "duplicate-heading",
  "malformed-content",
  "other",
]);

/**
 * How much it matters.
 *
 * Only `blocking` stops a final export. Everything else informs the author
 * and gets out of the way — a review tool that refuses to let someone
 * publish over a "medium" stylistic note would be worse than useless.
 */
export const findingSeverityEnum = pgEnum("finding_severity", [
  "info",
  "low",
  "medium",
  "high",
  "blocking",
]);

/** Where a finding is in its life. */
export const findingStatusEnum = pgEnum("finding_status", [
  "open",
  "accepted",
  "edited",
  "resolved",
  "dismissed",
]);

/**
 * What produced the finding.
 *
 * The distinction is shown in the UI, because it changes how much weight a
 * finding deserves. A deterministic check found something that is
 * definitely there; an AI review found something it *believes* is there.
 */
export const detectionMethodEnum = pgEnum("detection_method", [
  "deterministic",
  "ai",
  "user",
]);

/**
 * One thing worth the author's attention in their manuscript.
 *
 * Findings are advisory records, never edits. Nothing in this table is
 * applied automatically: `suggested_text` sits beside `original_text`
 * until the author accepts it, and accepting routes through the ordinary
 * chapter save with its version check.
 */
export const manuscriptFindings = pgTable(
  "manuscript_findings",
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
    /** Null for manuscript-wide findings (cross-chapter repetition, say). */
    chapterId: uuid("chapter_id").references(() => manuscriptChapters.id, {
      onDelete: "cascade",
    }),
    /** The AI run that produced it, when one did. */
    generationId: uuid("generation_id").references(() => aiGenerations.id, {
      onDelete: "set null",
    }),
    findingType: findingTypeEnum("finding_type").notNull(),
    severity: findingSeverityEnum("severity").notNull().default("low"),
    title: text("title").notNull(),
    description: text("description").notNull(),
    /** The passage as it stands. Bounded — never a whole chapter. */
    originalText: text("original_text"),
    /** What could replace it. Null when the finding needs judgement, not a swap. */
    suggestedText: text("suggested_text"),
    /** Human-readable location, e.g. "Chapter 3, paragraph 12". */
    locationReference: text("location_reference"),
    status: findingStatusEnum("status").notNull().default("open"),
    detectionMethod: detectionMethodEnum("detection_method").notNull(),
    /**
     * 0-100. Only meaningful for AI findings; deterministic ones are 100
     * because they matched a rule rather than an inference.
     */
    confidence: integer("confidence"),
    /**
     * Whether the author has to decide rather than the tool. Set for
     * anything touching a factual claim, a personal story, or intentional
     * stylistic repetition.
     */
    requiresAuthorJudgment: integer("requires_author_judgment").notNull().default(0),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The review workspace's primary query: open findings for a manuscript,
    // worst first.
    index("manuscript_findings_manuscript_status_idx").on(
      table.manuscriptId,
      table.status,
      table.severity,
    ),
    index("manuscript_findings_chapter_idx").on(table.chapterId, table.status),
    index("manuscript_findings_user_idx").on(table.userId),
    index("manuscript_findings_project_idx").on(table.projectId),
  ],
);

export type ManuscriptFinding = typeof manuscriptFindings.$inferSelect;
export type NewManuscriptFinding = typeof manuscriptFindings.$inferInsert;
