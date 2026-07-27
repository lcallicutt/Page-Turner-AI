import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { aiGenerations } from "./ai-generations";
import { projects } from "./projects";
import { users } from "./users";

/**
 * Generated title options. Options accumulate across generation runs (each
 * run is grouped by generation_id); choosing one stamps `selected_at` here
 * and copies the pair onto the project.
 */
export const titleOptions = pgTable(
  "title_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    generationId: uuid("generation_id").references(() => aiGenerations.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    /** Naming style, e.g. "how-to", "benefit-driven". */
    style: text("style").notNull(),
    rationale: text("rationale"),
    /** Position within its generation run. */
    sortOrder: integer("sort_order").notNull().default(0),
    selectedAt: timestamp("selected_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("title_options_project_created_idx").on(table.projectId, table.createdAt),
    index("title_options_user_id_idx").on(table.userId),
  ],
);

export type TitleOption = typeof titleOptions.$inferSelect;
export type NewTitleOption = typeof titleOptions.$inferInsert;
