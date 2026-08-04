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
import { aiGenerations } from "./ai-generations";
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

/** Campaign lifecycle, shared by email and social campaigns. */
export const launchCampaignStatusEnum = pgEnum("launch_campaign_status", [
  "draft",
  "preparing",
  "ready",
  "active",
  "completed",
  "archived",
]);

/**
 * Lifecycle of one piece of launch content (an email message, a social
 * post). "scheduled_externally" and "sent_externally"/"posted_externally"
 * record what the author did in their own tools — this product never
 * sends or posts anything.
 */
export const launchContentStatusEnum = pgEnum("launch_content_status", [
  "draft",
  "reviewed",
  "approved",
  "scheduled_externally",
  "sent_externally",
  "superseded",
  "archived",
]);

/** Who produced a content version. AI output stays draft until a human approves. */
export const launchCreatedByEnum = pgEnum("launch_created_by", [
  "user",
  "ai",
  "template",
  "system",
]);

/**
 * One email campaign under the launch — typically the seven-email launch
 * sequence, but announcement, review-request, and evergreen campaigns
 * coexist under the same profile.
 *
 * No email provider is integrated and no credential is ever stored:
 * `sender_name` and `reply_to_label` are display labels for the author's
 * planning, not account settings. Sending happens in the author's own
 * platform; this product prepares the content.
 */
export const emailCampaigns = pgTable(
  "email_campaigns",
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
    name: text("name").notNull(),
    /** e.g. seven_email_launch, announcement, review_request, evergreen, custom. */
    campaignType: text("campaign_type").notNull().default("custom"),
    audienceSegment: text("audience_segment"),
    goal: text("goal"),
    status: launchCampaignStatusEnum("status").notNull().default("draft"),
    scheduledStartAt: timestamp("scheduled_start_at", { withTimezone: true }),
    scheduledEndAt: timestamp("scheduled_end_at", { withTimezone: true }),
    senderName: text("sender_name"),
    replyToLabel: text("reply_to_label"),
    callToActionUrl: text("call_to_action_url"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("email_campaigns_profile_idx").on(table.launchProfileId),
    index("email_campaigns_project_idx").on(table.projectId),
    index("email_campaigns_user_idx").on(table.userId),
    index("email_campaigns_status_idx").on(table.status),
  ],
);

/**
 * One version of one email in a campaign. Versions are preserved: a new
 * draft supersedes rather than overwrites, and exactly one version per
 * (campaign, message_key) is current. Body HTML passes through the shared
 * rich-text sanitizer on every write path — manual and AI alike — and
 * AI-created versions stay "draft" until the author explicitly approves.
 */
export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    emailCampaignId: uuid("email_campaign_id")
      .notNull()
      .references(() => emailCampaigns.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Position in the sequence, 1-based. */
    sequenceNumber: integer("sequence_number").notNull(),
    /** Stable key, e.g. "problem", "author-story", "launch-day". */
    messageKey: text("message_key").notNull(),
    purpose: text("purpose"),
    subjectLine: text("subject_line"),
    previewText: text("preview_text"),
    bodyHtml: text("body_html").notNull().default(""),
    bodyPlainText: text("body_plain_text").notNull().default(""),
    callToActionText: text("call_to_action_text"),
    callToActionUrl: text("call_to_action_url"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    status: launchContentStatusEnum("status").notNull().default("draft"),
    versionNumber: integer("version_number").notNull().default(1),
    isCurrent: integer("is_current").notNull().default(1),
    createdBy: launchCreatedByEnum("created_by").notNull().default("user"),
    generationId: uuid("generation_id").references(() => aiGenerations.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("email_messages_version_unique").on(
      table.emailCampaignId,
      table.messageKey,
      table.versionNumber,
    ),
    index("email_messages_campaign_idx").on(table.emailCampaignId),
    index("email_messages_project_idx").on(table.projectId),
    index("email_messages_user_idx").on(table.userId),
    index("email_messages_status_idx").on(table.status),
  ],
);

export type EmailCampaign = typeof emailCampaigns.$inferSelect;
export type NewEmailCampaign = typeof emailCampaigns.$inferInsert;
export type EmailMessage = typeof emailMessages.$inferSelect;
export type NewEmailMessage = typeof emailMessages.$inferInsert;
export type LaunchContentStatus = (typeof launchContentStatusEnum.enumValues)[number];
