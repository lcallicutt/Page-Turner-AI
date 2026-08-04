import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { checklistStatusEnum } from "./publishing-checklist";
import { projects } from "./projects";
import { users } from "./users";

/**
 * Author Central tasks, seeded per project and ticked by the author.
 *
 * The product never logs in to Author Central and never uploads anything
 * on the author's behalf — these rows track that the author did each
 * step themselves, with their own notes and links.
 */
export const authorCentralTasks = pgTable(
  "author_central_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Stable key from the definitions, e.g. "account-opened". */
    taskKey: text("task_key").notNull(),
    title: text("title").notNull(),
    status: checklistStatusEnum("status").notNull().default("not_started"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    notes: text("notes"),
    externalUrl: text("external_url"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("author_central_tasks_key_unique").on(table.projectId, table.taskKey),
    index("author_central_tasks_user_idx").on(table.userId),
  ],
);

export type AuthorCentralTask = typeof authorCentralTasks.$inferSelect;
export type NewAuthorCentralTask = typeof authorCentralTasks.$inferInsert;
