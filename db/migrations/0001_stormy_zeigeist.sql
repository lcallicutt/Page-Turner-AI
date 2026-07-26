CREATE TYPE "public"."reader_experience_level" AS ENUM('beginner', 'some-experience', 'intermediate', 'advanced', 'mixed');--> statement-breakpoint
CREATE TYPE "public"."preferred_writing_time" AS ENUM('early-morning', 'morning', 'afternoon', 'evening', 'late-night', 'flexible');--> statement-breakpoint
CREATE TYPE "public"."book_type" AS ENUM('nonfiction-ebook', 'business-guide', 'how-to-guide', 'workbook', 'self-help', 'faith-based', 'memoir', 'lead-magnet', 'other');--> statement-breakpoint
CREATE TYPE "public"."activity_type" AS ENUM('project_created', 'planning_step_completed', 'planning_completed', 'project_renamed', 'project_duplicated', 'project_archived', 'project_restored');--> statement-breakpoint
CREATE TABLE "book_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"why_writing" text,
	"reader_transformation" text,
	"primary_problem" text,
	"desired_reader_action" text,
	"personal_connection" text,
	"reader_age_range" text,
	"reader_occupation" text,
	"reader_experience_level" "reader_experience_level",
	"reader_biggest_challenge" text,
	"reader_desired_outcome" text,
	"reader_common_objections" text[],
	"reader_fears" text[],
	"reader_motivations" text[],
	"unique_angle" text,
	"competing_books" text,
	"book_difference" text,
	"core_book_promise" text,
	"credibility_reason" text,
	"target_word_count" integer,
	"daily_word_goal" integer,
	"weekly_writing_days" integer,
	"planned_start_date" date,
	"target_completion_date" date,
	"preferred_writing_time" "preferred_writing_time",
	"planning_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chapter_plan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"chapter_number" integer NOT NULL,
	"working_title" text,
	"main_topic" text,
	"key_points" text[],
	"reader_outcome" text,
	"estimated_word_count" integer,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"activity_type" "activity_type" NOT NULL,
	"description" text NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "current_stage" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "current_stage" SET DEFAULT 'book-vision'::text;--> statement-breakpoint
DROP TYPE "public"."project_stage";--> statement-breakpoint
CREATE TYPE "public"."project_stage" AS ENUM('book-vision', 'reader-avatar', 'positioning', 'writing-plan', 'chapter-plan', 'plan-summary');--> statement-breakpoint
UPDATE "projects" SET "current_stage" = CASE WHEN "current_stage" = 'positioning' THEN 'positioning' WHEN "current_stage" IN ('titles', 'outline', 'writing', 'publishing', 'launch') THEN 'plan-summary' ELSE 'book-vision' END WHERE "current_stage" NOT IN ('book-vision', 'reader-avatar', 'positioning', 'writing-plan', 'chapter-plan', 'plan-summary');--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "current_stage" SET DEFAULT 'book-vision'::"public"."project_stage";--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "current_stage" SET DATA TYPE "public"."project_stage" USING "current_stage"::"public"."project_stage";--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "status" SET DEFAULT 'planning'::text;--> statement-breakpoint
DROP TYPE "public"."project_status";--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('planning', 'outline', 'writing', 'editing', 'publishing', 'launched', 'archived');--> statement-breakpoint
UPDATE "projects" SET "status" = CASE WHEN "status" = 'in_progress' THEN 'writing' WHEN "status" = 'completed' THEN 'launched' ELSE 'planning' END WHERE "status" NOT IN ('planning', 'outline', 'writing', 'editing', 'publishing', 'launched', 'archived');--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "status" SET DEFAULT 'planning'::"public"."project_status";--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "status" SET DATA TYPE "public"."project_status" USING "status"::"public"."project_status";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "internal_description" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "book_type" "book_type" DEFAULT 'nonfiction-ebook' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "last_opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
UPDATE "projects" SET "archived_at" = now() WHERE "status" = 'archived' AND "archived_at" IS NULL;--> statement-breakpoint
ALTER TABLE "book_plans" ADD CONSTRAINT "book_plans_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_plans" ADD CONSTRAINT "book_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_plan_items" ADD CONSTRAINT "chapter_plan_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_plan_items" ADD CONSTRAINT "chapter_plan_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "book_plans_project_id_unique" ON "book_plans" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "chapter_plan_items_project_id_idx" ON "chapter_plan_items" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_plan_items_project_sort_unique" ON "chapter_plan_items" USING btree ("project_id","sort_order");--> statement-breakpoint
CREATE INDEX "project_activities_user_created_idx" ON "project_activities" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "project_activities_project_id_idx" ON "project_activities" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "projects_user_updated_idx" ON "projects" USING btree ("user_id","updated_at");