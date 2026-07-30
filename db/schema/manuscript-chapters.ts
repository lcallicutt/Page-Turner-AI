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
import { manuscripts } from "./manuscripts";
import { outlineChapters } from "./outline-chapters";
import { projects } from "./projects";
import { users } from "./users";

/** Lifecycle of a single chapter within the manuscript. */
export const chapterStatusEnum = pgEnum("chapter_status", [
  "not-started",
  "drafting",
  "drafted",
  "in-review",
  "approved",
]);

/**
 * One chapter of the manuscript — the author's actual book text.
 *
 * `content` holds the sanitized rich-text body. `word_count` is written
 * only by server code that recomputes it from `content`; a count sent by a
 * browser is never stored, because progress and the dashboard are derived
 * from it.
 *
 * `current_version` names the chapter_versions row the editor is writing
 * against. Every save must present the version it believes is current, so
 * two tabs (or a generation racing a save) cannot silently overwrite each
 * other — the same optimistic-concurrency contract the outline editor uses.
 */
export const manuscriptChapters = pgTable(
  "manuscript_chapters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    manuscriptId: uuid("manuscript_id")
      .notNull()
      .references(() => manuscripts.id, { onDelete: "cascade" }),
    // project/user denormalized so every ownership check is one WHERE
    // predicate, exactly as outline_chapters does.
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Provenance: the outline chapter this was seeded from, if any. */
    outlineChapterId: uuid("outline_chapter_id").references(() => outlineChapters.id, {
      onDelete: "set null",
    }),
    chapterNumber: integer("chapter_number").notNull(),
    sortOrder: integer("sort_order").notNull(),
    title: text("title").notNull(),
    /** Sanitized rich text. Empty string before any drafting happens. */
    content: text("content").notNull().default(""),
    /** Server-computed from `content`. Never accepted from the client. */
    wordCount: integer("word_count").notNull().default(0),
    /** Target length for this chapter; falls back to the writing profile. */
    targetWordCount: integer("target_word_count"),
    status: chapterStatusEnum("status").notNull().default("not-started"),
    /** AI-written recap of the chapter as drafted; regenerated on demand. */
    summary: text("summary"),
    /** Monotonic per-chapter version counter; the editor's concurrency token. */
    currentVersion: integer("current_version").notNull().default(0),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    lastGeneratedAt: timestamp("last_generated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("manuscript_chapters_manuscript_sort_unique").on(
      table.manuscriptId,
      table.sortOrder,
    ),
    index("manuscript_chapters_project_id_idx").on(table.projectId),
    index("manuscript_chapters_user_id_idx").on(table.userId),
  ],
);

export type ManuscriptChapter = typeof manuscriptChapters.$inferSelect;
export type NewManuscriptChapter = typeof manuscriptChapters.$inferInsert;
