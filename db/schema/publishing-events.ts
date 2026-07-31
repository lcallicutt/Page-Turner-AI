import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

export const publishingEventTypeEnum = pgEnum("publishing_event_type", [
  "preparation_started",
  "metadata_completed",
  "export_selected",
  "upload_started",
  "upload_completed",
  "preview_reviewed",
  "proof_ordered",
  "proof_received",
  "corrections_required",
  "resubmitted",
  "listing_live",
  "listing_verified",
  "author_central_started",
  "author_central_completed",
  "listing_updated",
]);

/**
 * The publishing timeline — append-only, like every other history in the
 * product. Each row records something the author did or observed, with
 * their own notes and dates. Nothing here is confirmed with Amazon, and
 * no field may hold account credentials or financial details.
 */
export const publishingEvents = pgTable(
  "publishing_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventType: publishingEventTypeEnum("event_type").notNull(),
    /** When it happened, per the author — distinct from when it was recorded. */
    eventDate: timestamp("event_date", { withTimezone: true }).notNull(),
    title: text("title").notNull(),
    description: text("description"),
    externalUrl: text("external_url"),
    metadata: jsonb("metadata").$type<Record<string, string | number>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("publishing_events_project_idx").on(table.projectId, table.eventDate),
    index("publishing_events_user_idx").on(table.userId),
  ],
);

export type PublishingEvent = typeof publishingEvents.$inferSelect;
export type NewPublishingEvent = typeof publishingEvents.$inferInsert;
