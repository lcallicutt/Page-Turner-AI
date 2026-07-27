CREATE TYPE "public"."generation_kind" AS ENUM('positioning', 'titles', 'outline', 'outline-chapter');--> statement-breakpoint
CREATE TYPE "public"."generation_status" AS ENUM('pending', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."ai_stage" AS ENUM('not-started', 'positioning', 'titles', 'outline', 'outline-approved');--> statement-breakpoint
CREATE TYPE "public"."outline_status" AS ENUM('none', 'draft', 'approved');--> statement-breakpoint
CREATE TYPE "public"."outline_source" AS ENUM('generated', 'edited', 'restored');--> statement-breakpoint
CREATE TABLE "ai_generations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" "generation_kind" NOT NULL,
	"status" "generation_status" DEFAULT 'pending' NOT NULL,
	"prompt_version" text NOT NULL,
	"provider" text,
	"model" text,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ai_usage_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"limit_at_period_start" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "positioning_recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"generation_id" uuid,
	"content" jsonb NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "title_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"generation_id" uuid,
	"title" text NOT NULL,
	"subtitle" text,
	"style" text NOT NULL,
	"rationale" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"selected_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outlines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"source" "outline_source" NOT NULL,
	"generation_id" uuid,
	"restored_from_version" integer,
	"is_current" boolean DEFAULT false NOT NULL,
	"introduction_summary" text,
	"introduction_hook" text,
	"conclusion_summary" text,
	"conclusion_call_to_action" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outline_chapters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"outline_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"chapter_number" integer NOT NULL,
	"sort_order" integer NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"key_points" text[],
	"reader_outcome" text,
	"estimated_word_count" integer,
	"sections" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "selected_title" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "selected_subtitle" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "ai_stage" "ai_stage" DEFAULT 'not-started' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "outline_status" "outline_status" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "outline_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_generations" ADD CONSTRAINT "ai_generations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_generations" ADD CONSTRAINT "ai_generations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage_periods" ADD CONSTRAINT "ai_usage_periods_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positioning_recommendations" ADD CONSTRAINT "positioning_recommendations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positioning_recommendations" ADD CONSTRAINT "positioning_recommendations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positioning_recommendations" ADD CONSTRAINT "positioning_recommendations_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "title_options" ADD CONSTRAINT "title_options_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "title_options" ADD CONSTRAINT "title_options_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "title_options" ADD CONSTRAINT "title_options_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlines" ADD CONSTRAINT "outlines_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlines" ADD CONSTRAINT "outlines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlines" ADD CONSTRAINT "outlines_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outline_chapters" ADD CONSTRAINT "outline_chapters_outline_id_outlines_id_fk" FOREIGN KEY ("outline_id") REFERENCES "public"."outlines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outline_chapters" ADD CONSTRAINT "outline_chapters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outline_chapters" ADD CONSTRAINT "outline_chapters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_generations_user_created_idx" ON "ai_generations" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_generations_project_created_idx" ON "ai_generations" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_generations_pending_unique" ON "ai_generations" USING btree ("project_id","kind") WHERE "ai_generations"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "ai_usage_periods_user_period_unique" ON "ai_usage_periods" USING btree ("user_id","period_start");--> statement-breakpoint
CREATE INDEX "positioning_recs_project_created_idx" ON "positioning_recommendations" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "positioning_recs_user_id_idx" ON "positioning_recommendations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "title_options_project_created_idx" ON "title_options" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "title_options_user_id_idx" ON "title_options" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "outlines_project_version_unique" ON "outlines" USING btree ("project_id","version");--> statement-breakpoint
CREATE INDEX "outlines_project_current_idx" ON "outlines" USING btree ("project_id","is_current");--> statement-breakpoint
CREATE INDEX "outlines_user_id_idx" ON "outlines" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "outline_chapters_outline_sort_unique" ON "outline_chapters" USING btree ("outline_id","sort_order");--> statement-breakpoint
CREATE INDEX "outline_chapters_project_id_idx" ON "outline_chapters" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "outline_chapters_user_id_idx" ON "outline_chapters" USING btree ("user_id");