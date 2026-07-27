import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { outlines } from "./outlines";
import { projects } from "./projects";
import { users } from "./users";

/** A section within an outline chapter. Sections are optional. */
export interface OutlineChapterSection {
  title: string;
  summary: string;
}

/**
 * Chapters belonging to one outline version. Rows are written once with
 * their outline and only touched again by chapter-level regeneration or an
 * edit that produced this version.
 */
export const outlineChapters = pgTable(
  "outline_chapters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    outlineId: uuid("outline_id")
      .notNull()
      .references(() => outlines.id, { onDelete: "cascade" }),
    // project/user are denormalized so every ownership check stays a single
    // WHERE predicate — the same pattern as chapter_plan_items.
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    sortOrder: integer("sort_order").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    keyPoints: text("key_points").array(),
    readerOutcome: text("reader_outcome"),
    estimatedWordCount: integer("estimated_word_count"),
    /** Optional section breakdown; null when the chapter has no sections. */
    sections: jsonb("sections").$type<OutlineChapterSection[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("outline_chapters_outline_sort_unique").on(table.outlineId, table.sortOrder),
    index("outline_chapters_project_id_idx").on(table.projectId),
    index("outline_chapters_user_id_idx").on(table.userId),
  ],
);

export type OutlineChapter = typeof outlineChapters.$inferSelect;
export type NewOutlineChapter = typeof outlineChapters.$inferInsert;
