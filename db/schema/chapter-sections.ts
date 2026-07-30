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
import { aiGenerations } from "./ai-generations";
import { manuscriptChapters } from "./manuscript-chapters";
import { projects } from "./projects";
import { users } from "./users";

/** Whether a section has been drafted yet. */
export const sectionStatusEnum = pgEnum("section_status", ["planned", "drafted"]);

/**
 * Sections within a chapter, for authors who would rather build a chapter a
 * piece at a time than accept a whole draft at once.
 *
 * Sections are normalized (rather than JSON on the chapter) because each one
 * is independently generated, edited, and word-counted, and because a
 * generation targets exactly one section row — an id is a far safer target
 * than an array index that reordering can invalidate.
 *
 * A section's text is composed into the chapter body on demand; the chapter
 * `content` column remains the single thing that gets exported.
 */
export const chapterSections = pgTable(
  "chapter_sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chapterId: uuid("chapter_id")
      .notNull()
      .references(() => manuscriptChapters.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    title: text("title").notNull(),
    /** What the section should cover — from the outline or the author. */
    summary: text("summary"),
    /** Sanitized rich text for this section alone. */
    content: text("content").notNull().default(""),
    /** Server-computed from `content`. */
    wordCount: integer("word_count").notNull().default(0),
    targetWordCount: integer("target_word_count"),
    status: sectionStatusEnum("status").notNull().default("planned"),
    generationId: uuid("generation_id").references(() => aiGenerations.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("chapter_sections_chapter_sort_unique").on(table.chapterId, table.sortOrder),
    index("chapter_sections_project_id_idx").on(table.projectId),
    index("chapter_sections_user_id_idx").on(table.userId),
  ],
);

export type ChapterSection = typeof chapterSections.$inferSelect;
export type NewChapterSection = typeof chapterSections.$inferInsert;
