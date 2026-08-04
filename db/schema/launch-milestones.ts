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
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

export const milestoneStatusEnum = pgEnum("launch_milestone_status", [
  "pending",
  "completed",
  "skipped",
]);

/**
 * Named moments in the launch (cover reveal, launch day, retrospective).
 * A milestone records that the author reached — or deliberately skipped —
 * a moment; it is coarser than a task and shown on the calendar.
 * Preorder milestones stay optional: not every author uses preorders.
 */
export const launchMilestones = pgTable(
  "launch_milestones",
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
    /** Stable key, e.g. "cover_reveal", "launch_day", "retrospective_complete". */
    milestoneKey: text("milestone_key").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    targetDate: timestamp("target_date", { withTimezone: true }),
    actualDate: timestamp("actual_date", { withTimezone: true }),
    status: milestoneStatusEnum("status").notNull().default("pending"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("launch_milestones_key_unique").on(table.launchProfileId, table.milestoneKey),
    index("launch_milestones_project_idx").on(table.projectId),
    index("launch_milestones_user_idx").on(table.userId),
  ],
);

export type LaunchMilestone = typeof launchMilestones.$inferSelect;
export type NewLaunchMilestone = typeof launchMilestones.$inferInsert;
