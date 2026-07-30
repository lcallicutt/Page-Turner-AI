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

/** What produced a chapter version. */
export const chapterVersionSourceEnum = pgEnum("chapter_version_source", [
  "generated",
  "section-generated",
  "ai-edit",
  "edited",
  "restored",
]);

/**
 * Immutable snapshots of a chapter's text.
 *
 * A row is written *before* anything replaces the chapter body — every
 * generation, accepted AI edit, and round of manual editing leaves the
 * previous text recoverable. Nothing in the codebase updates or deletes a
 * version row, which is what makes restore and compare trustworthy.
 *
 * Restoring does not rewind the counter: it appends a new version whose
 * body is copied from the old one, so history stays linear and an author
 * can always undo an undo.
 */
export const chapterVersions = pgTable(
  "chapter_versions",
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
    /** 1-based, monotonically increasing per chapter. */
    version: integer("version").notNull(),
    source: chapterVersionSourceEnum("source").notNull(),
    /** The generation that produced this text, when AI wrote it. */
    generationId: uuid("generation_id").references(() => aiGenerations.id, {
      onDelete: "set null",
    }),
    /** Set when source = restored: the version this body was copied from. */
    restoredFromVersion: integer("restored_from_version"),
    title: text("title").notNull(),
    content: text("content").notNull(),
    /** Recomputed server-side when the version is written. */
    wordCount: integer("word_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("chapter_versions_chapter_version_unique").on(table.chapterId, table.version),
    index("chapter_versions_project_id_idx").on(table.projectId),
    index("chapter_versions_user_id_idx").on(table.userId),
  ],
);

export type ChapterVersion = typeof chapterVersions.$inferSelect;
export type NewChapterVersion = typeof chapterVersions.$inferInsert;
