import {
  index,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { text } from "drizzle-orm/pg-core";
import { exportJobs } from "./export-jobs";
import { projects } from "./projects";
import { users } from "./users";

/** The editions an author may prepare. Hardcover is stored for the future. */
export const publishingFormatEnum = pgEnum("publishing_format", [
  "ebook",
  "paperback",
  "hardcover",
]);

/**
 * Where the book is in its journey to a live listing.
 *
 * These describe what the *author has recorded*, never what Amazon said —
 * the product has no connection to Amazon and does not pretend to.
 */
export const publishingStatusEnum = pgEnum("publishing_status", [
  "not_started",
  "preparing",
  "ready_for_upload",
  "uploaded",
  "in_review",
  "live",
  "update_needed",
  "archived",
]);

/** Derived server-side from saved data; never accepted from a client. */
export const publishingReadinessEnum = pgEnum("publishing_readiness_status", [
  "not_ready",
  "warnings",
  "ready",
  "published",
]);

/**
 * One publishing workspace per project.
 *
 * `selected_export_id` names the export the author intends to upload —
 * a decision, not a computation, because the latest export is not always
 * the intended one. It is deliberately `set null` on delete: removing an
 * export file must not tear down the publishing record built around it.
 *
 * The three `*_at` verification stamps record that the author confirmed
 * something at a moment in time. They are evidence of a check, not a
 * guarantee the thing is still true — which is why readiness warns when
 * the manuscript changes after `manuscript_verified_at`.
 */
export const publishingProfiles = pgTable(
  "publishing_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    formats: publishingFormatEnum("formats").array().notNull().default([]),
    /** e.g. "amazon.com". A label the author chose, not an integration. */
    primaryMarketplace: text("primary_marketplace").notNull().default("amazon.com"),
    publishingStatus: publishingStatusEnum("publishing_status")
      .notNull()
      .default("not_started"),
    readinessStatus: publishingReadinessEnum("readiness_status")
      .notNull()
      .default("not_ready"),
    selectedExportId: uuid("selected_export_id").references(() => exportJobs.id, {
      onDelete: "set null",
    }),
    manuscriptVerifiedAt: timestamp("manuscript_verified_at", { withTimezone: true }),
    coverVerifiedAt: timestamp("cover_verified_at", { withTimezone: true }),
    metadataCompletedAt: timestamp("metadata_completed_at", { withTimezone: true }),
    checklistCompletedAt: timestamp("checklist_completed_at", { withTimezone: true }),
    plannedPublishDate: timestamp("planned_publish_date", { withTimezone: true }),
    actualPublishDate: timestamp("actual_publish_date", { withTimezone: true }),
    liveListingUrl: text("live_listing_url"),
    authorCentralUrl: text("author_central_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("publishing_profiles_project_unique").on(table.projectId),
    index("publishing_profiles_user_idx").on(table.userId),
    index("publishing_profiles_status_idx").on(table.publishingStatus),
  ],
);

export type PublishingProfile = typeof publishingProfiles.$inferSelect;
export type NewPublishingProfile = typeof publishingProfiles.$inferInsert;
export type PublishingFormat = (typeof publishingFormatEnum.enumValues)[number];
