import {
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

/** How compressed the launch runway is. */
export const launchTypeEnum = pgEnum("launch_type", [
  "30_day",
  "14_day",
  "7_day",
  "same_day",
  "evergreen",
  "custom",
]);

/**
 * Where the launch is in its life. These record what the *author* did —
 * nothing here is set by AI, by a client-supplied value, or by any
 * retailer integration (none exists).
 */
export const launchStatusEnum = pgEnum("launch_status", [
  "not_started",
  "planning",
  "preparing",
  "ready",
  "active",
  "post_launch",
  "completed",
  "paused",
  "archived",
]);

/**
 * What the author wants from the launch. Sales is one valid goal among
 * many, never the assumed one — a coach launching for authority or a
 * consultant launching for leads is not "failing" at revenue.
 */
export const launchGoalEnum = pgEnum("launch_goal", [
  "awareness",
  "sales",
  "email_list_growth",
  "reviews",
  "authority",
  "lead_generation",
  "community_growth",
  "client_acquisition",
  "custom",
]);

/**
 * One primary launch workspace per project — the original book launch.
 * Multiple email and social campaigns hang off this one profile, and
 * evergreen campaigns continue after the launch completes. A second
 * concurrent launch profile per project is deliberately not supported;
 * re-launches reuse the profile with new campaigns. (Documented in
 * docs/launch-architecture.md.)
 *
 * URLs stored here are public links the author supplies (sales page,
 * checkout page, retailer listing). They are validated https-only and
 * never fetched by the server. No payment provider is integrated; a
 * future commerce phase may build on these fields without schema change.
 *
 * The budget is the author's own planning number in their own currency —
 * an input they track, never advice, never a spend the product executes.
 */
export const launchProfiles = pgTable(
  "launch_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    launchName: text("launch_name"),
    launchType: launchTypeEnum("launch_type"),
    launchStatus: launchStatusEnum("launch_status").notNull().default("not_started"),
    primaryGoal: launchGoalEnum("primary_goal"),
    secondaryGoals: launchGoalEnum("secondary_goals").array().notNull().default([]),
    /**
     * Which channels this launch actually uses. Empty means "not chosen
     * yet". Readiness and completion only count channels selected here —
     * an email-only launch is never blocked by missing social posts.
     */
    selectedChannels: text("selected_channels").array().notNull().default([]),
    targetLaunchDate: timestamp("target_launch_date", { withTimezone: true }),
    /** IANA zone name, e.g. "America/New_York". Dates derive in this zone. */
    launchTimezone: text("launch_timezone").notNull().default("UTC"),
    plannedPublicationDate: timestamp("planned_publication_date", { withTimezone: true }),
    actualPublicationDate: timestamp("actual_publication_date", { withTimezone: true }),
    launchWindowStart: timestamp("launch_window_start", { withTimezone: true }),
    launchWindowEnd: timestamp("launch_window_end", { withTimezone: true }),
    primaryMarketplace: text("primary_marketplace").notNull().default("amazon.com"),
    primarySalesUrl: text("primary_sales_url"),
    backupSalesUrl: text("backup_sales_url"),
    /** The author's own estimate — a planning input, never verified. */
    audienceSizeEstimate: integer("audience_size_estimate"),
    budgetAmount: numeric("budget_amount", { precision: 12, scale: 2 }),
    budgetCurrency: text("budget_currency").notNull().default("USD"),
    strategyNotes: text("strategy_notes"),
    /** Which timeline template version seeded the current tasks. */
    timelineTemplateVersion: text("timeline_template_version"),
    timelineGeneratedAt: timestamp("timeline_generated_at", { withTimezone: true }),
    preparationCompletedAt: timestamp("preparation_completed_at", { withTimezone: true }),
    launchStartedAt: timestamp("launch_started_at", { withTimezone: true }),
    launchCompletedAt: timestamp("launch_completed_at", { withTimezone: true }),
    retrospectiveCompletedAt: timestamp("retrospective_completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("launch_profiles_project_unique").on(table.projectId),
    index("launch_profiles_user_idx").on(table.userId),
    index("launch_profiles_status_idx").on(table.launchStatus),
  ],
);

export type LaunchProfile = typeof launchProfiles.$inferSelect;
export type NewLaunchProfile = typeof launchProfiles.$inferInsert;
export type LaunchType = (typeof launchTypeEnum.enumValues)[number];
export type LaunchStatus = (typeof launchStatusEnum.enumValues)[number];
export type LaunchGoal = (typeof launchGoalEnum.enumValues)[number];
