import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * Lifecycle status of a book project. Phase 2 replaces the Phase 1
 * placeholder values with the publishing-journey vocabulary the product uses.
 */
export const projectStatusEnum = pgEnum("project_status", [
  "planning",
  "outline",
  "writing",
  "editing",
  "publishing",
  "launched",
  "archived",
]);

/** Current step within the guided planning workflow. */
export const projectStageEnum = pgEnum("project_stage", [
  "book-vision",
  "reader-avatar",
  "positioning",
  "writing-plan",
  "chapter-plan",
  "plan-summary",
]);

/**
 * Where the project stands in the AI workflow. Advances monotonically:
 * positioning → titles → outline → outline approval → chapter writing →
 * a fully drafted manuscript.
 */
export const aiStageEnum = pgEnum("ai_stage", [
  "not-started",
  "positioning",
  "titles",
  "outline",
  "outline-approved",
  // Phase 4: the chapter writing studio.
  "chapter-writing",
  "manuscript-complete",
]);

/** Lifecycle of the project's outline. */
export const outlineStatusEnum = pgEnum("outline_status", ["none", "draft", "approved"]);

export const bookTypeEnum = pgEnum("book_type", [
  "nonfiction-ebook",
  "business-guide",
  "how-to-guide",
  "workbook",
  "self-help",
  "faith-based",
  "memoir",
  "lead-magnet",
  "other",
]);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    internalDescription: text("internal_description"),
    bookType: bookTypeEnum("book_type").notNull().default("nonfiction-ebook"),
    status: projectStatusEnum("status").notNull().default("planning"),
    currentStage: projectStageEnum("current_stage").notNull().default("book-vision"),
    progressPercentage: integer("progress_percentage").notNull().default(0),
    // --- Phase 3: AI positioning, titles, and outline -----------------
    selectedTitle: text("selected_title"),
    selectedSubtitle: text("selected_subtitle"),
    aiStage: aiStageEnum("ai_stage").notNull().default("not-started"),
    outlineStatus: outlineStatusEnum("outline_status").notNull().default("none"),
    outlineApprovedAt: timestamp("outline_approved_at", { withTimezone: true }),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("projects_user_id_idx").on(table.userId),
    // Dashboard lists are always "my projects, most recently updated first".
    index("projects_user_updated_idx").on(table.userId, table.updatedAt),
  ],
);

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
