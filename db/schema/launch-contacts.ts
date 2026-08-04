import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { aiGenerations } from "./ai-generations";
import { launchCreatedByEnum, launchContentStatusEnum } from "./email-campaigns";
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

export const outreachStatusEnum = pgEnum("launch_outreach_status", [
  "not_contacted",
  "draft_ready",
  "contacted",
  "interested",
  "confirmed",
  "declined",
  "no_response",
  "completed",
  "archived",
]);

/**
 * One person or organization the author personally knows or personally
 * chose to approach for their launch. This is simple launch-team
 * tracking, not a CRM:
 *
 * - Contacts are entered by the author one at a time — never imported
 *   from scraping, never bulk-loaded.
 * - `consent_status` records the honest basis for contacting (an
 *   existing relationship, an opt-in, or "none recorded"); the product
 *   never implies consent that was not recorded.
 * - Nothing is ever contacted automatically, and the UI never encourages
 *   unsolicited bulk messaging.
 * - Contact details never appear in activity summaries or AI prompts;
 *   prompts receive at most the contact *type* and relationship context.
 */
export const launchContacts = pgTable(
  "launch_contacts",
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
    organization: text("organization"),
    /** e.g. launch_team, partner, influencer, podcast_host, reviewer, friend. */
    contactType: text("contact_type").notNull().default("launch_team"),
    email: text("email"),
    socialHandle: text("social_handle"),
    /** How the author knows them, in their own words. */
    relationship: text("relationship"),
    outreachStatus: outreachStatusEnum("outreach_status").notNull().default("not_contacted"),
    /** e.g. existing_relationship, opted_in, requested, none_recorded. */
    consentStatus: text("consent_status").notNull().default("none_recorded"),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("launch_contacts_profile_idx").on(table.launchProfileId),
    index("launch_contacts_project_idx").on(table.projectId),
    index("launch_contacts_user_idx").on(table.userId),
    index("launch_contacts_status_idx").on(table.outreachStatus),
    index("launch_contacts_follow_up_idx").on(table.followUpAt),
  ],
);

/**
 * One version of an outreach draft — a launch-team invite, a podcast
 * pitch, a thank-you. The author copies it into their own tools and
 * sends it themselves. Ethical boundaries are enforced at the edge and
 * in prompts: honest reviews only, no compensation for positive
 * coverage, no fabricated familiarity.
 */
export const outreachMessages = pgTable(
  "outreach_messages",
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
    /** Null for a reusable draft not aimed at one contact. */
    launchContactId: uuid("launch_contact_id").references(() => launchContacts.id, {
      onDelete: "cascade",
    }),
    /** e.g. launch_team_invite, podcast_pitch, review_copy_offer, thank_you. */
    messageType: text("message_type").notNull().default("custom"),
    subject: text("subject"),
    body: text("body").notNull().default(""),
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
    index("outreach_messages_profile_idx").on(table.launchProfileId),
    index("outreach_messages_project_idx").on(table.projectId),
    index("outreach_messages_user_idx").on(table.userId),
    index("outreach_messages_contact_idx").on(table.launchContactId),
  ],
);

export type LaunchContact = typeof launchContacts.$inferSelect;
export type NewLaunchContact = typeof launchContacts.$inferInsert;
export type OutreachMessage = typeof outreachMessages.$inferSelect;
export type NewOutreachMessage = typeof outreachMessages.$inferInsert;
