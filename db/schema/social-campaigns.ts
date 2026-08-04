import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { aiGenerations } from "./ai-generations";
import {
  launchCampaignStatusEnum,
  launchContentStatusEnum,
  launchCreatedByEnum,
} from "./email-campaigns";
import { launchAssets } from "./launch-assets";
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

/**
 * One social campaign under the launch (cover reveal, countdown, launch
 * week, evergreen…). Platforms are an open vocabulary — labels the
 * author selected, validated at the edge, never accounts. Nothing here
 * connects to any platform and nothing is ever posted by the product.
 */
export const socialCampaigns = pgTable(
  "social_campaigns",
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
    /** e.g. cover_reveal, countdown, launch_week, post_launch, evergreen, custom. */
    campaignType: text("campaign_type").notNull().default("custom"),
    /** e.g. instagram, facebook, linkedin, pinterest, x, tiktok, youtube, threads. */
    selectedPlatforms: text("selected_platforms").array().notNull().default([]),
    goal: text("goal"),
    status: launchCampaignStatusEnum("status").notNull().default("draft"),
    startDate: timestamp("start_date", { withTimezone: true }),
    endDate: timestamp("end_date", { withTimezone: true }),
    callToActionUrl: text("call_to_action_url"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("social_campaigns_profile_idx").on(table.launchProfileId),
    index("social_campaigns_project_idx").on(table.projectId),
    index("social_campaigns_user_idx").on(table.userId),
    index("social_campaigns_status_idx").on(table.status),
  ],
);

/**
 * One version of one social post, platform-specific on purpose: a
 * LinkedIn post and an Instagram caption for the same moment are
 * different records with genuinely different content, not one text with
 * the platform renamed. Versions are preserved; AI-created versions
 * stay "draft" until the author approves. Hashtags are suggestions the
 * author edits — never a reach claim.
 */
export const socialPosts = pgTable(
  "social_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    socialCampaignId: uuid("social_campaign_id")
      .notNull()
      .references(() => socialCampaigns.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Stable key within the campaign, e.g. "countdown-3", "launch-day". */
    postKey: text("post_key").notNull(),
    platform: text("platform").notNull(),
    /** e.g. announcement, countdown, cover_reveal, launch_day, review_request. */
    contentType: text("content_type").notNull().default("custom"),
    caption: text("caption").notNull().default(""),
    headline: text("headline"),
    callToAction: text("call_to_action"),
    hashtags: text("hashtags").array().notNull().default([]),
    /** Optional visual the post uses. */
    assetId: uuid("asset_id").references(() => launchAssets.id, { onDelete: "set null" }),
    /** Free-text direction for the visual, when no asset record exists yet. */
    visualDirection: text("visual_direction"),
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
    uniqueIndex("social_posts_version_unique").on(
      table.socialCampaignId,
      table.postKey,
      table.platform,
      table.versionNumber,
    ),
    index("social_posts_campaign_idx").on(table.socialCampaignId),
    index("social_posts_project_idx").on(table.projectId),
    index("social_posts_user_idx").on(table.userId),
    index("social_posts_status_idx").on(table.status),
  ],
);

export type SocialCampaign = typeof socialCampaigns.$inferSelect;
export type NewSocialCampaign = typeof socialCampaigns.$inferInsert;
export type SocialPost = typeof socialPosts.$inferSelect;
export type NewSocialPost = typeof socialPosts.$inferInsert;
