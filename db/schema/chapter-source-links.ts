import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { manuscriptChapters } from "./manuscript-chapters";
import { projectSources } from "./project-sources";
import { projects } from "./projects";
import { users } from "./users";

/**
 * Which sources the author wants a given chapter written from.
 *
 * This is what keeps generation prompts small and deliberate: a chapter is
 * never handed the whole source library, only the material its author
 * attached to it. The link row carries project and user too, so attaching a
 * source is itself an ownership-checked write — a chapter can only ever
 * link to a source from the same project.
 */
export const chapterSourceLinks = pgTable(
  "chapter_source_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chapterId: uuid("chapter_id")
      .notNull()
      .references(() => manuscriptChapters.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => projectSources.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** How the author wants this source used in this chapter. */
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("chapter_source_links_chapter_source_unique").on(
      table.chapterId,
      table.sourceId,
    ),
    index("chapter_source_links_project_id_idx").on(table.projectId),
    index("chapter_source_links_user_id_idx").on(table.userId),
  ],
);

export type ChapterSourceLink = typeof chapterSourceLinks.$inferSelect;
export type NewChapterSourceLink = typeof chapterSourceLinks.$inferInsert;
