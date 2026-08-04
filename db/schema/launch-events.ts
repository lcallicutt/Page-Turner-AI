import { index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

export const launchEventTypeEnum = pgEnum("launch_event_type", [
  "launch_planning_started",
  "strategy_selected",
  "launch_date_set",
  "timeline_generated",
  "checklist_completed",
  "asset_approved",
  "email_campaign_approved",
  "social_campaign_approved",
  "cover_reveal_completed",
  "launch_team_started",
  "launch_team_confirmed",
  "book_live",
  "launch_started",
  "launch_day_completed",
  "review_request_started",
  "results_recorded",
  "launch_completed",
  "retrospective_completed",
]);

/**
 * Append-only launch timeline — the record the history page reads.
 * Titles and descriptions carry names and counts only: never a contact's
 * email or handle, never a private note, never a metric the author
 * marked private. Rows are written by the service layer, not clients.
 */
export const launchEvents = pgTable(
  "launch_events",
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
    eventType: launchEventTypeEnum("event_type").notNull(),
    /** The author's date for the event — distinct from created_at. */
    eventDate: timestamp("event_date", { withTimezone: true }).notNull(),
    title: text("title").notNull(),
    description: text("description"),
    externalUrl: text("external_url"),
    metadata: jsonb("metadata").$type<Record<string, string | number>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("launch_events_profile_idx").on(table.launchProfileId),
    index("launch_events_project_date_idx").on(table.projectId, table.eventDate),
    index("launch_events_user_idx").on(table.userId),
  ],
);

export type LaunchEvent = typeof launchEvents.$inferSelect;
export type NewLaunchEvent = typeof launchEvents.$inferInsert;
