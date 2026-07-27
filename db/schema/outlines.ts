import {
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  integer,
} from "drizzle-orm/pg-core";
import { aiGenerations } from "./ai-generations";
import { projects } from "./projects";
import { users } from "./users";

/** How an outline version came to exist. */
export const outlineSourceEnum = pgEnum("outline_source", ["generated", "edited", "restored"]);

/**
 * Outline versions. Outlines are immutable-ish snapshots: generating,
 * saving a round of edits, or restoring an old version each creates a new
 * row and moves the `is_current` flag. Old versions are retained so the
 * author can always get earlier work back.
 */
export const outlines = pgTable(
  "outlines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** 1-based, monotonically increasing per project. */
    version: integer("version").notNull(),
    source: outlineSourceEnum("source").notNull(),
    /** Set when source = generated / the generation that produced it. */
    generationId: uuid("generation_id").references(() => aiGenerations.id, {
      onDelete: "set null",
    }),
    /** Set when source = restored: the version this one was copied from. */
    restoredFromVersion: integer("restored_from_version"),
    isCurrent: boolean("is_current").notNull().default(false),
    introductionSummary: text("introduction_summary"),
    introductionHook: text("introduction_hook"),
    conclusionSummary: text("conclusion_summary"),
    conclusionCallToAction: text("conclusion_call_to_action"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("outlines_project_version_unique").on(table.projectId, table.version),
    index("outlines_project_current_idx").on(table.projectId, table.isCurrent),
    index("outlines_user_id_idx").on(table.userId),
  ],
);

export type Outline = typeof outlines.$inferSelect;
export type NewOutline = typeof outlines.$inferInsert;
