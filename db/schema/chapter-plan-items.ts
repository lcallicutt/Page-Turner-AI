import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

/**
 * A planned chapter. `keyPoints` is a Postgres text[] rather than JSON so the
 * database enforces the element type; contents are still validated by Zod
 * (length and count limits) before any write.
 */
export const chapterPlanItems = pgTable(
  "chapter_plan_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    workingTitle: text("working_title"),
    mainTopic: text("main_topic"),
    keyPoints: text("key_points").array(),
    readerOutcome: text("reader_outcome"),
    estimatedWordCount: integer("estimated_word_count"),
    sortOrder: integer("sort_order").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chapter_plan_items_project_id_idx").on(table.projectId),
    uniqueIndex("chapter_plan_items_project_sort_unique").on(table.projectId, table.sortOrder),
  ],
);

export type ChapterPlanItem = typeof chapterPlanItems.$inferSelect;
export type NewChapterPlanItem = typeof chapterPlanItems.$inferInsert;
