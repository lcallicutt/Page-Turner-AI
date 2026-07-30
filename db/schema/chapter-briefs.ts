import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { manuscriptChapters } from "./manuscript-chapters";
import { projects } from "./projects";
import { users } from "./users";

/**
 * The author's instructions for one chapter, written before it is drafted.
 *
 * Kept separate from the chapter row so a brief survives redrafting: the
 * chapter body can be regenerated many times, but what the author asked for
 * stays put. Every field here is user-authored and therefore untrusted —
 * the prompt layer sanitizes it into delimited data blocks.
 */
export const chapterBriefs = pgTable(
  "chapter_briefs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chapterId: uuid("chapter_id")
      .notNull()
      .unique()
      .references(() => manuscriptChapters.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** What this chapter is for, in the author's words. */
    purpose: text("purpose"),
    keyPoints: text("key_points").array(),
    readerOutcome: text("reader_outcome"),
    /** Material the author insists appears. */
    mustInclude: text("must_include").array(),
    /** Material the author insists stays out. */
    mustAvoid: text("must_avoid").array(),
    openingHook: text("opening_hook"),
    closingTransition: text("closing_transition"),
    targetWordCount: integer("target_word_count"),
    /** Chapter-specific tone override; the writing profile is the default. */
    toneNotes: text("tone_notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chapter_briefs_project_id_idx").on(table.projectId),
    index("chapter_briefs_user_id_idx").on(table.userId),
  ],
);

export type ChapterBrief = typeof chapterBriefs.$inferSelect;
export type NewChapterBrief = typeof chapterBriefs.$inferInsert;
