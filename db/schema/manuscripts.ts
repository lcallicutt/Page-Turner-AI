import {
  index,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { outlines } from "./outlines";
import { projects } from "./projects";
import { users } from "./users";

/** Where the manuscript as a whole stands. */
export const manuscriptStatusEnum = pgEnum("manuscript_status", [
  "not-started",
  "drafting",
  "in-review",
  "complete",
]);

/**
 * The writing workspace for one project — created once from an approved
 * outline and then owned by the author.
 *
 * One row per project. It records which outline version seeded it so the
 * workspace can tell the author when the outline has moved on beneath
 * them, without ever silently rewriting chapters they have drafted.
 */
export const manuscripts = pgTable(
  "manuscripts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .unique()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The outline version this workspace was initialized from. */
    outlineId: uuid("outline_id").references(() => outlines.id, { onDelete: "set null" }),
    outlineVersion: integer("outline_version"),
    status: manuscriptStatusEnum("status").notNull().default("not-started"),
    /** Word target for the finished book, copied from the plan at init. */
    targetWordCount: integer("target_word_count"),
    initializedAt: timestamp("initialized_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("manuscripts_user_id_idx").on(table.userId)],
);

export type Manuscript = typeof manuscripts.$inferSelect;
export type NewManuscript = typeof manuscripts.$inferInsert;
