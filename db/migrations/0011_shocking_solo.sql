CREATE TYPE "public"."launch_campaign_status" AS ENUM('draft', 'preparing', 'ready', 'active', 'completed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."launch_content_status" AS ENUM('draft', 'reviewed', 'approved', 'scheduled_externally', 'sent_externally', 'superseded', 'archived');--> statement-breakpoint
CREATE TYPE "public"."launch_created_by" AS ENUM('user', 'ai', 'template', 'system');--> statement-breakpoint
CREATE TYPE "public"."launch_goal" AS ENUM('awareness', 'sales', 'email_list_growth', 'reviews', 'authority', 'lead_generation', 'community_growth', 'client_acquisition', 'custom');--> statement-breakpoint
CREATE TYPE "public"."launch_status" AS ENUM('not_started', 'planning', 'preparing', 'ready', 'active', 'post_launch', 'completed', 'paused', 'archived');--> statement-breakpoint
CREATE TYPE "public"."launch_type" AS ENUM('30_day', '14_day', '7_day', 'same_day', 'evergreen', 'custom');--> statement-breakpoint
CREATE TYPE "public"."launch_task_source" AS ENUM('template', 'user', 'ai', 'system');--> statement-breakpoint
CREATE TYPE "public"."launch_milestone_status" AS ENUM('pending', 'completed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."launch_asset_status" AS ENUM('missing', 'planned', 'drafting', 'ready', 'approved', 'outdated', 'not_applicable');--> statement-breakpoint
CREATE TYPE "public"."launch_outreach_status" AS ENUM('not_contacted', 'draft_ready', 'contacted', 'interested', 'confirmed', 'declined', 'no_response', 'completed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."review_workflow_status" AS ENUM('draft', 'ready', 'active', 'completed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."launch_event_type" AS ENUM('launch_planning_started', 'strategy_selected', 'launch_date_set', 'timeline_generated', 'checklist_completed', 'asset_approved', 'email_campaign_approved', 'social_campaign_approved', 'cover_reveal_completed', 'launch_team_started', 'launch_team_confirmed', 'book_live', 'launch_started', 'launch_day_completed', 'review_request_started', 'results_recorded', 'launch_completed', 'retrospective_completed');--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-strategy';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-email-campaign';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-email-message';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-email-revision';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-subject-lines';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-social-campaign';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-social-post';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-platform-adaptation';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-cover-reveal';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-outreach';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-review-request';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'launch-retrospective';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_planning_started';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_strategy_selected';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_date_set';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_timeline_generated';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_task_completed';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_milestone_completed';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_asset_approved';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'email_campaign_created';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'email_message_approved';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'social_campaign_created';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'social_post_approved';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'cover_reveal_prepared';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_team_started';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_outreach_prepared';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'review_workflow_approved';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_started';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_day_completed';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_results_recorded';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_completed';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'launch_retrospective_completed';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'project_journey_completed';--> statement-breakpoint
CREATE TABLE "email_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"campaign_type" text DEFAULT 'custom' NOT NULL,
	"audience_segment" text,
	"goal" text,
	"status" "launch_campaign_status" DEFAULT 'draft' NOT NULL,
	"scheduled_start_at" timestamp with time zone,
	"scheduled_end_at" timestamp with time zone,
	"sender_name" text,
	"reply_to_label" text,
	"call_to_action_url" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email_campaign_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"sequence_number" integer NOT NULL,
	"message_key" text NOT NULL,
	"purpose" text,
	"subject_line" text,
	"preview_text" text,
	"body_html" text DEFAULT '' NOT NULL,
	"body_plain_text" text DEFAULT '' NOT NULL,
	"call_to_action_text" text,
	"call_to_action_url" text,
	"scheduled_for" timestamp with time zone,
	"status" "launch_content_status" DEFAULT 'draft' NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"is_current" integer DEFAULT 1 NOT NULL,
	"created_by" "launch_created_by" DEFAULT 'user' NOT NULL,
	"generation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "launch_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"launch_name" text,
	"launch_type" "launch_type",
	"launch_status" "launch_status" DEFAULT 'not_started' NOT NULL,
	"primary_goal" "launch_goal",
	"secondary_goals" "launch_goal"[] DEFAULT '{}' NOT NULL,
	"selected_channels" text[] DEFAULT '{}' NOT NULL,
	"target_launch_date" timestamp with time zone,
	"launch_timezone" text DEFAULT 'UTC' NOT NULL,
	"planned_publication_date" timestamp with time zone,
	"actual_publication_date" timestamp with time zone,
	"launch_window_start" timestamp with time zone,
	"launch_window_end" timestamp with time zone,
	"primary_marketplace" text DEFAULT 'amazon.com' NOT NULL,
	"primary_sales_url" text,
	"backup_sales_url" text,
	"audience_size_estimate" integer,
	"budget_amount" numeric(12, 2),
	"budget_currency" text DEFAULT 'USD' NOT NULL,
	"strategy_notes" text,
	"timeline_template_version" text,
	"timeline_generated_at" timestamp with time zone,
	"preparation_completed_at" timestamp with time zone,
	"launch_started_at" timestamp with time zone,
	"launch_completed_at" timestamp with time zone,
	"retrospective_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "launch_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"template_key" text,
	"section" text NOT NULL,
	"channel" text DEFAULT 'all' NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"status" "checklist_status" DEFAULT 'not_started' NOT NULL,
	"required_level" "required_level" DEFAULT 'recommended' NOT NULL,
	"relative_day" integer,
	"due_date" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	"assigned_to" text,
	"dependency_keys" text[] DEFAULT '{}' NOT NULL,
	"evidence_url" text,
	"evidence_note" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"source" "launch_task_source" DEFAULT 'template' NOT NULL,
	"outdated_template" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "launch_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"milestone_key" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"target_date" timestamp with time zone,
	"actual_date" timestamp with time zone,
	"status" "launch_milestone_status" DEFAULT 'pending' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "launch_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"asset_type" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"status" "launch_asset_status" DEFAULT 'planned' NOT NULL,
	"external_url" text,
	"storage_reference" text,
	"format" text,
	"platform" text,
	"version_label" text,
	"required_for" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "social_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"campaign_type" text DEFAULT 'custom' NOT NULL,
	"selected_platforms" text[] DEFAULT '{}' NOT NULL,
	"goal" text,
	"status" "launch_campaign_status" DEFAULT 'draft' NOT NULL,
	"start_date" timestamp with time zone,
	"end_date" timestamp with time zone,
	"call_to_action_url" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "social_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"social_campaign_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"post_key" text NOT NULL,
	"platform" text NOT NULL,
	"content_type" text DEFAULT 'custom' NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"headline" text,
	"call_to_action" text,
	"hashtags" text[] DEFAULT '{}' NOT NULL,
	"asset_id" uuid,
	"visual_direction" text,
	"scheduled_for" timestamp with time zone,
	"status" "launch_content_status" DEFAULT 'draft' NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"is_current" integer DEFAULT 1 NOT NULL,
	"created_by" "launch_created_by" DEFAULT 'user' NOT NULL,
	"generation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "launch_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"organization" text,
	"contact_type" text DEFAULT 'launch_team' NOT NULL,
	"email" text,
	"social_handle" text,
	"relationship" text,
	"outreach_status" "launch_outreach_status" DEFAULT 'not_contacted' NOT NULL,
	"consent_status" text DEFAULT 'none_recorded' NOT NULL,
	"last_contacted_at" timestamp with time zone,
	"follow_up_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outreach_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"launch_contact_id" uuid,
	"message_type" text DEFAULT 'custom' NOT NULL,
	"subject" text,
	"body" text DEFAULT '' NOT NULL,
	"status" "launch_content_status" DEFAULT 'draft' NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"is_current" integer DEFAULT 1 NOT NULL,
	"created_by" "launch_created_by" DEFAULT 'user' NOT NULL,
	"generation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_request_workflows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"workflow_name" text NOT NULL,
	"audience" text,
	"timing" text,
	"request_text" text DEFAULT '' NOT NULL,
	"follow_up_text" text,
	"thank_you_text" text,
	"destination_url" text,
	"status" "review_workflow_status" DEFAULT 'draft' NOT NULL,
	"honesty_acknowledged" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "launch_metrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"metric_date" timestamp with time zone NOT NULL,
	"metric_type" text NOT NULL,
	"metric_value" numeric(14, 2) NOT NULL,
	"metric_unit" text DEFAULT 'count' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"source_url" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "launch_retrospectives" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"goal_summary" text,
	"wins" text,
	"challenges" text,
	"lessons" text,
	"best_channel" text,
	"best_content" text,
	"audience_feedback" text,
	"what_to_repeat" text,
	"what_to_change" text,
	"next_30_days" text,
	"next_90_days" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "launch_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"launch_profile_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"event_type" "launch_event_type" NOT NULL,
	"event_date" timestamp with time zone NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"external_url" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_email_campaign_id_email_campaigns_id_fk" FOREIGN KEY ("email_campaign_id") REFERENCES "public"."email_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_profiles" ADD CONSTRAINT "launch_profiles_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_profiles" ADD CONSTRAINT "launch_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_tasks" ADD CONSTRAINT "launch_tasks_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_tasks" ADD CONSTRAINT "launch_tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_tasks" ADD CONSTRAINT "launch_tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_milestones" ADD CONSTRAINT "launch_milestones_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_milestones" ADD CONSTRAINT "launch_milestones_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_milestones" ADD CONSTRAINT "launch_milestones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_assets" ADD CONSTRAINT "launch_assets_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_assets" ADD CONSTRAINT "launch_assets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_assets" ADD CONSTRAINT "launch_assets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_campaigns" ADD CONSTRAINT "social_campaigns_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_campaigns" ADD CONSTRAINT "social_campaigns_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_campaigns" ADD CONSTRAINT "social_campaigns_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_social_campaign_id_social_campaigns_id_fk" FOREIGN KEY ("social_campaign_id") REFERENCES "public"."social_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_asset_id_launch_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."launch_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_contacts" ADD CONSTRAINT "launch_contacts_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_contacts" ADD CONSTRAINT "launch_contacts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_contacts" ADD CONSTRAINT "launch_contacts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_launch_contact_id_launch_contacts_id_fk" FOREIGN KEY ("launch_contact_id") REFERENCES "public"."launch_contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_request_workflows" ADD CONSTRAINT "review_request_workflows_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_request_workflows" ADD CONSTRAINT "review_request_workflows_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_request_workflows" ADD CONSTRAINT "review_request_workflows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_metrics" ADD CONSTRAINT "launch_metrics_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_metrics" ADD CONSTRAINT "launch_metrics_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_metrics" ADD CONSTRAINT "launch_metrics_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_retrospectives" ADD CONSTRAINT "launch_retrospectives_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_retrospectives" ADD CONSTRAINT "launch_retrospectives_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_retrospectives" ADD CONSTRAINT "launch_retrospectives_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_events" ADD CONSTRAINT "launch_events_launch_profile_id_launch_profiles_id_fk" FOREIGN KEY ("launch_profile_id") REFERENCES "public"."launch_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_events" ADD CONSTRAINT "launch_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_events" ADD CONSTRAINT "launch_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_campaigns_profile_idx" ON "email_campaigns" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "email_campaigns_project_idx" ON "email_campaigns" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "email_campaigns_user_idx" ON "email_campaigns" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "email_campaigns_status_idx" ON "email_campaigns" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "email_messages_version_unique" ON "email_messages" USING btree ("email_campaign_id","message_key","version_number");--> statement-breakpoint
CREATE INDEX "email_messages_campaign_idx" ON "email_messages" USING btree ("email_campaign_id");--> statement-breakpoint
CREATE INDEX "email_messages_project_idx" ON "email_messages" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "email_messages_user_idx" ON "email_messages" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "email_messages_status_idx" ON "email_messages" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "launch_profiles_project_unique" ON "launch_profiles" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "launch_profiles_user_idx" ON "launch_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "launch_profiles_status_idx" ON "launch_profiles" USING btree ("launch_status");--> statement-breakpoint
CREATE UNIQUE INDEX "launch_tasks_template_key_unique" ON "launch_tasks" USING btree ("launch_profile_id","template_key");--> statement-breakpoint
CREATE INDEX "launch_tasks_profile_idx" ON "launch_tasks" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "launch_tasks_project_idx" ON "launch_tasks" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "launch_tasks_user_idx" ON "launch_tasks" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "launch_tasks_status_idx" ON "launch_tasks" USING btree ("status");--> statement-breakpoint
CREATE INDEX "launch_tasks_due_idx" ON "launch_tasks" USING btree ("due_date");--> statement-breakpoint
CREATE UNIQUE INDEX "launch_milestones_key_unique" ON "launch_milestones" USING btree ("launch_profile_id","milestone_key");--> statement-breakpoint
CREATE INDEX "launch_milestones_project_idx" ON "launch_milestones" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "launch_milestones_user_idx" ON "launch_milestones" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "launch_assets_profile_idx" ON "launch_assets" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "launch_assets_project_idx" ON "launch_assets" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "launch_assets_user_idx" ON "launch_assets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "launch_assets_status_idx" ON "launch_assets" USING btree ("status");--> statement-breakpoint
CREATE INDEX "social_campaigns_profile_idx" ON "social_campaigns" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "social_campaigns_project_idx" ON "social_campaigns" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "social_campaigns_user_idx" ON "social_campaigns" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "social_campaigns_status_idx" ON "social_campaigns" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "social_posts_version_unique" ON "social_posts" USING btree ("social_campaign_id","post_key","platform","version_number");--> statement-breakpoint
CREATE INDEX "social_posts_campaign_idx" ON "social_posts" USING btree ("social_campaign_id");--> statement-breakpoint
CREATE INDEX "social_posts_project_idx" ON "social_posts" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "social_posts_user_idx" ON "social_posts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "social_posts_status_idx" ON "social_posts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "launch_contacts_profile_idx" ON "launch_contacts" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "launch_contacts_project_idx" ON "launch_contacts" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "launch_contacts_user_idx" ON "launch_contacts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "launch_contacts_status_idx" ON "launch_contacts" USING btree ("outreach_status");--> statement-breakpoint
CREATE INDEX "launch_contacts_follow_up_idx" ON "launch_contacts" USING btree ("follow_up_at");--> statement-breakpoint
CREATE INDEX "outreach_messages_profile_idx" ON "outreach_messages" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "outreach_messages_project_idx" ON "outreach_messages" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "outreach_messages_user_idx" ON "outreach_messages" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "outreach_messages_contact_idx" ON "outreach_messages" USING btree ("launch_contact_id");--> statement-breakpoint
CREATE INDEX "review_workflows_profile_idx" ON "review_request_workflows" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "review_workflows_project_idx" ON "review_request_workflows" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "review_workflows_user_idx" ON "review_request_workflows" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "launch_metrics_profile_idx" ON "launch_metrics" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "launch_metrics_project_idx" ON "launch_metrics" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "launch_metrics_user_idx" ON "launch_metrics" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "launch_metrics_date_idx" ON "launch_metrics" USING btree ("metric_date");--> statement-breakpoint
CREATE INDEX "launch_metrics_type_idx" ON "launch_metrics" USING btree ("metric_type");--> statement-breakpoint
CREATE INDEX "launch_retros_profile_idx" ON "launch_retrospectives" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "launch_retros_project_idx" ON "launch_retrospectives" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "launch_retros_user_idx" ON "launch_retrospectives" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "launch_events_profile_idx" ON "launch_events" USING btree ("launch_profile_id");--> statement-breakpoint
CREATE INDEX "launch_events_project_date_idx" ON "launch_events" USING btree ("project_id","event_date");--> statement-breakpoint
CREATE INDEX "launch_events_user_idx" ON "launch_events" USING btree ("user_id");