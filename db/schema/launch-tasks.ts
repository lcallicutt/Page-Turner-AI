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
import { checklistStatusEnum, requiredLevelEnum } from "./publishing-checklist";
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

/** Where a task came from. Template tasks can be regenerated; user tasks never are. */
export const launchTaskSourceEnum = pgEnum("launch_task_source", [
  "template",
  "user",
  "ai",
  "system",
]);

/**
 * One launch task — a timeline item, a checklist item, or a custom task
 * the author added. The launch checklist and the timeline are the same
 * records viewed by section vs. by date.
 *
 * Rules the readiness model depends on:
 * - A **skipped required task never counts as complete** (same rule as
 *   the KDP checklist; the shared `checklist_status` enum is reused).
 * - **Overdue is derived** from `due_date` at read time, never stored —
 *   a stored "overdue" status goes stale the moment the author reschedules.
 * - Tasks whose `channel` is not among the profile's selected channels
 *   are not applicable and neither block nor count.
 * - Regeneration marks orphaned template tasks `outdated_template = 1`
 *   rather than deleting them; completed work is never destroyed.
 *
 * `relative_day` is the template's offset from launch day (negative =
 * before). `due_date` is the concrete date derived from the author's
 * launch date and time zone — editable afterward without detaching the
 * task from its template key.
 */
export const launchTasks = pgTable(
  "launch_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    launchProfileId: uuid("launch_profile_id")
      .notNull()
      .references(() => launchProfiles.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Stable key from the timeline/checklist templates; null for custom tasks. */
    templateKey: text("template_key"),
    /** e.g. strategy, book-listing, assets, email, social, outreach, launch-day, post-launch. */
    section: text("section").notNull(),
    /**
     * Which channel the task belongs to: "all", "email", "social",
     * "outreach", "reviews". Non-"all" tasks apply only when the channel
     * is selected on the profile.
     */
    channel: text("channel").notNull().default("all"),
    title: text("title").notNull(),
    description: text("description"),
    status: checklistStatusEnum("status").notNull().default("not_started"),
    requiredLevel: requiredLevelEnum("required_level").notNull().default("recommended"),
    relativeDay: integer("relative_day"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    /** A label the author typed ("me", "VA", a first name) — never an account. */
    assignedTo: text("assigned_to"),
    /** Template keys this task waits on. Keys survive regeneration; ids would not. */
    dependencyKeys: text("dependency_keys").array().notNull().default([]),
    evidenceUrl: text("evidence_url"),
    evidenceNote: text("evidence_note"),
    sortOrder: integer("sort_order").notNull().default(0),
    source: launchTaskSourceEnum("source").notNull().default("template"),
    /** 1 when a regeneration no longer includes this template task. */
    outdatedTemplate: integer("outdated_template").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("launch_tasks_template_key_unique").on(
      table.launchProfileId,
      table.templateKey,
    ),
    index("launch_tasks_profile_idx").on(table.launchProfileId),
    index("launch_tasks_project_idx").on(table.projectId),
    index("launch_tasks_user_idx").on(table.userId),
    index("launch_tasks_status_idx").on(table.status),
    index("launch_tasks_due_idx").on(table.dueDate),
  ],
);

export type LaunchTask = typeof launchTasks.$inferSelect;
export type NewLaunchTask = typeof launchTasks.$inferInsert;
