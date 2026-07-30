import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

/** What kind of material a source holds. */
export const sourceTypeEnum = pgEnum("source_type", [
  "note",
  "story",
  "quote",
  "statistic",
  "interview",
  "framework",
  "reference",
]);

/**
 * The author's own research and raw material for one project: notes,
 * anecdotes they lived, quotes they gathered, data they trust.
 *
 * Two rules govern this table and are enforced everywhere it is read:
 *
 * 1. **Sources are private.** `content` is the author's unpublished
 *    material and is never written to logs or the activity feed.
 * 2. **Sources never cross a project boundary.** Every read is scoped by
 *    project *and* user, so material from one book can never be pulled
 *    into another book's prompt — let alone another author's.
 *
 * A source is reference material, not instructions: the prompt layer places
 * it inside a data block like every other user-authored value.
 */
export const projectSources = pgTable(
  "project_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    sourceType: sourceTypeEnum("source_type").notNull().default("note"),
    /** The material itself. Private; redacted from all standard logging. */
    content: text("content").notNull(),
    /**
     * Where it came from, in the author's words. Stored verbatim and only
     * ever echoed back — the system never fabricates or "verifies" it.
     */
    attribution: text("attribution"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("project_sources_project_id_idx").on(table.projectId),
    index("project_sources_user_id_idx").on(table.userId),
  ],
);

export type ProjectSource = typeof projectSources.$inferSelect;
export type NewProjectSource = typeof projectSources.$inferInsert;
