import { index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

export const activityTypeEnum = pgEnum("activity_type", [
  "project_created",
  "planning_step_completed",
  "planning_completed",
  "project_renamed",
  "project_duplicated",
  "project_archived",
  "project_restored",
  // Phase 3: AI workflow milestones.
  "positioning_generated",
  "positioning_accepted",
  "titles_generated",
  "title_selected",
  "outline_generated",
  "outline_edited",
  "outline_restored",
  "outline_approved",
  // Phase 4: chapter writing milestones.
  "manuscript_initialized",
  "chapter_generated",
  "chapter_section_generated",
  "chapter_edited",
  "chapter_ai_edit_applied",
  "chapter_restored",
  "chapter_approved",
  "chapter_reopened",
  "writing_profile_updated",
  "source_added",
  // Phase 5: editing, formatting, and export milestones.
  "manuscript_reviewed",
  "finding_resolved",
  "finding_dismissed",
  "global_replacement_applied",
  "front_matter_updated",
  "back_matter_updated",
  "formatting_updated",
  "manuscript_exported",
  "export_deleted",
  // Phase 6: publishing preparation milestones.
  "publishing_started",
  "publishing_format_selected",
  "publishing_metadata_completed",
  "description_approved",
  "keyword_set_selected",
  "categories_shortlisted",
  "pricing_plan_selected",
  "isbn_decision_recorded",
  "publishing_export_selected",
  "file_readiness_verified",
  "checklist_section_completed",
  "upload_recorded",
  "preview_reviewed",
  "proof_ordered",
  "proof_received",
  "corrections_recorded",
  "listing_live",
  "listing_verified",
  "author_central_completed",
  // Phase 7: launch planning and marketing milestones.
  "launch_planning_started",
  "launch_strategy_selected",
  "launch_date_set",
  "launch_timeline_generated",
  "launch_task_completed",
  "launch_milestone_completed",
  "launch_asset_approved",
  "email_campaign_created",
  "email_message_approved",
  "social_campaign_created",
  "social_post_approved",
  "cover_reveal_prepared",
  "launch_team_started",
  "launch_outreach_prepared",
  "review_workflow_approved",
  "launch_started",
  "launch_day_completed",
  "launch_results_recorded",
  "launch_completed",
  "launch_retrospective_completed",
  "project_journey_completed",
]);

/**
 * Lightweight activity feed powering the dashboard's "Recent Activity" card.
 * `metadata` holds only non-sensitive identifiers (e.g. which step was
 * completed) — never manuscript or planning prose.
 */
export const projectActivities = pgTable(
  "project_activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activityType: activityTypeEnum("activity_type").notNull(),
    description: text("description").notNull(),
    metadata: jsonb("metadata").$type<Record<string, string | number>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("project_activities_user_created_idx").on(table.userId, table.createdAt),
    index("project_activities_project_id_idx").on(table.projectId),
  ],
);

export type ProjectActivity = typeof projectActivities.$inferSelect;
export type NewProjectActivity = typeof projectActivities.$inferInsert;
