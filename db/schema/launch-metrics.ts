import { index, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

/**
 * One manually recorded launch metric. Every value here is what the
 * author typed from their own dashboards — nothing is fetched, verified,
 * or attributed by the product, and the UI labels every figure "manual
 * entry". No causation or attribution is ever claimed from these rows.
 */
export const launchMetrics = pgTable(
  "launch_metrics",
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
    metricDate: timestamp("metric_date", { withTimezone: true }).notNull(),
    /** e.g. email_sent, sales, downloads, reviews, leads, custom. */
    metricType: text("metric_type").notNull(),
    metricValue: numeric("metric_value", { precision: 14, scale: 2 }).notNull(),
    /** e.g. count, currency, percent. A display label only. */
    metricUnit: text("metric_unit").notNull().default("count"),
    /** Where the author read the number, in their words — always manual. */
    source: text("source").notNull().default("manual"),
    sourceUrl: text("source_url"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("launch_metrics_profile_idx").on(table.launchProfileId),
    index("launch_metrics_project_idx").on(table.projectId),
    index("launch_metrics_user_idx").on(table.userId),
    index("launch_metrics_date_idx").on(table.metricDate),
    index("launch_metrics_type_idx").on(table.metricType),
  ],
);

/**
 * The author's own launch review — what worked, what to change. One per
 * launch profile in practice (enforced at the service layer so a
 * re-launch could keep history). AI may summarize what the author wrote
 * here; it never invents results the author did not record.
 */
export const launchRetrospectives = pgTable(
  "launch_retrospectives",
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
    goalSummary: text("goal_summary"),
    wins: text("wins"),
    challenges: text("challenges"),
    lessons: text("lessons"),
    bestChannel: text("best_channel"),
    bestContent: text("best_content"),
    audienceFeedback: text("audience_feedback"),
    whatToRepeat: text("what_to_repeat"),
    whatToChange: text("what_to_change"),
    next30Days: text("next_30_days"),
    next90Days: text("next_90_days"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("launch_retros_profile_idx").on(table.launchProfileId),
    index("launch_retros_project_idx").on(table.projectId),
    index("launch_retros_user_idx").on(table.userId),
  ],
);

export type LaunchMetric = typeof launchMetrics.$inferSelect;
export type NewLaunchMetric = typeof launchMetrics.$inferInsert;
export type LaunchRetrospective = typeof launchRetrospectives.$inferSelect;
export type NewLaunchRetrospective = typeof launchRetrospectives.$inferInsert;
