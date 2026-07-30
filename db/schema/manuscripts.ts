import { index, integer, pgEnum, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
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

/** How far the editing pass has come (Phase 5). */
export const editingStatusEnum = pgEnum("editing_status", [
  "not_started",
  "reviewing",
  "revisions_needed",
  "ready",
  "complete",
]);

/** How far formatting configuration has come (Phase 5). */
export const formattingStatusEnum = pgEnum("formatting_status", [
  "not_started",
  "configuring",
  "preview_ready",
  "ready",
  "invalid",
]);

/**
 * Whether the manuscript can be exported, and how loudly to warn.
 *
 * `warnings` still permits a *draft* export; only `blocked` stops one
 * outright. `ready` is the only state that permits a final export.
 */
export const exportReadinessEnum = pgEnum("export_readiness_status", [
  "not_ready",
  "warnings",
  "ready",
  "blocked",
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
    // --- Phase 5: editing, formatting, and export -----------------------
    editingStatus: editingStatusEnum("editing_status").notNull().default("not_started"),
    formattingStatus: formattingStatusEnum("formatting_status")
      .notNull()
      .default("not_started"),
    exportReadinessStatus: exportReadinessEnum("export_readiness_status")
      .notNull()
      .default("not_ready"),
    /**
     * The format profile an export uses unless one is named explicitly.
     * Deliberately not a foreign key constraint back to format_profiles:
     * profiles are user-scoped and deletable, and a manuscript pointing at
     * a deleted profile should fall back to the default rather than block
     * the delete.
     */
    currentFormatProfileId: uuid("current_format_profile_id"),
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
    lastFormattedAt: timestamp("last_formatted_at", { withTimezone: true }),
    lastExportedAt: timestamp("last_exported_at", { withTimezone: true }),
    /**
     * Denormalized count of findings still open. Recomputed from the
     * findings table by server code after every change — it is a cache for
     * the dashboard, never a source of truth, and never accepted from a
     * client.
     */
    unresolvedFindingCount: integer("unresolved_finding_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("manuscripts_user_id_idx").on(table.userId)],
);

export type Manuscript = typeof manuscripts.$inferSelect;
export type NewManuscript = typeof manuscripts.$inferInsert;
