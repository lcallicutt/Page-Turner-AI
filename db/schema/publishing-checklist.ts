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
import { publishingRequirementReferences } from "./publishing-requirements";
import { projects } from "./projects";
import { users } from "./users";

export const checklistStatusEnum = pgEnum("checklist_status", [
  "not_started",
  "in_progress",
  "completed",
  "skipped",
  "blocked",
  "needs_recheck",
]);

export const requiredLevelEnum = pgEnum("required_level", [
  "required",
  "recommended",
  "optional",
  "conditional",
]);

/**
 * One interactive KDP-checklist item, seeded per project from the
 * checklist definitions and owned by the author from then on.
 *
 * Two rules the readiness model depends on:
 *
 * - A **skipped required item never counts as complete.** Skipping is
 *   recorded honestly and the section shows it; only `completed` (or a
 *   `conditional` item whose condition does not apply) satisfies a
 *   requirement.
 * - **Evidence is optional.** A note, a URL, and dates help the author's
 *   future self; none of them is demanded, and no field here may hold a
 *   password, tax record, or banking detail — the account steps track
 *   *that the author did the step*, nothing more.
 */
export const publishingChecklistItems = pgTable(
  "publishing_checklist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Stable key from the definitions, e.g. "account.tax-info". */
    checklistKey: text("checklist_key").notNull(),
    /** e.g. prepare-files, account, book-details, upload, pricing, review, post. */
    section: text("section").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    /** Which edition this applies to; "all" for format-independent steps. */
    format: text("format").notNull().default("all"),
    status: checklistStatusEnum("status").notNull().default("not_started"),
    requiredLevel: requiredLevelEnum("required_level").notNull().default("recommended"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    evidenceUrl: text("evidence_url"),
    evidenceNote: text("evidence_note"),
    requirementReferenceId: uuid("requirement_reference_id").references(
      () => publishingRequirementReferences.id,
      { onDelete: "set null" },
    ),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("publishing_checklist_key_unique").on(table.projectId, table.checklistKey),
    index("publishing_checklist_project_idx").on(table.projectId),
    index("publishing_checklist_user_idx").on(table.userId),
    index("publishing_checklist_status_idx").on(table.status),
  ],
);

export type PublishingChecklistItem = typeof publishingChecklistItems.$inferSelect;
export type NewPublishingChecklistItem = typeof publishingChecklistItems.$inferInsert;
