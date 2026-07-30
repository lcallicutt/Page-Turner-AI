CREATE TYPE "public"."section_status" AS ENUM('planned', 'drafted');--> statement-breakpoint
CREATE TYPE "public"."chapter_version_source" AS ENUM('generated', 'section-generated', 'ai-edit', 'edited', 'restored');--> statement-breakpoint
CREATE TYPE "public"."reading_level" AS ENUM('general', 'beginner', 'intermediate', 'advanced');--> statement-breakpoint
CREATE TYPE "public"."writing_formality" AS ENUM('conversational', 'balanced', 'professional', 'academic');--> statement-breakpoint
CREATE TYPE "public"."writing_intensity" AS ENUM('none', 'light', 'moderate', 'heavy');--> statement-breakpoint
CREATE TYPE "public"."writing_person" AS ENUM('first', 'second', 'third');--> statement-breakpoint
CREATE TYPE "public"."source_type" AS ENUM('note', 'story', 'quote', 'statistic', 'interview', 'framework', 'reference');--> statement-breakpoint
CREATE TYPE "public"."manuscript_status" AS ENUM('not-started', 'drafting', 'in-review', 'complete');--> statement-breakpoint
CREATE TYPE "public"."chapter_status" AS ENUM('not-started', 'drafting', 'drafted', 'in-review', 'approved');--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'chapter-draft-generation';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'chapter-section-generation';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'chapter-introduction-generation';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'chapter-conclusion-generation';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'chapter-transition-generation';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'chapter-summary-generation';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'rewrite-selection';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'expand-selection';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'shorten-selection';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'simplify-selection';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'strengthen-selection';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'tone-adjustment';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'clarity-improvement';--> statement-breakpoint
ALTER TYPE "public"."generation_kind" ADD VALUE 'grammar-improvement';--> statement-breakpoint
ALTER TYPE "public"."ai_stage" ADD VALUE 'chapter-writing';--> statement-breakpoint
ALTER TYPE "public"."ai_stage" ADD VALUE 'manuscript-complete';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'manuscript_initialized';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'chapter_generated';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'chapter_section_generated';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'chapter_edited';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'chapter_ai_edit_applied';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'chapter_restored';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'chapter_approved';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'chapter_reopened';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'writing_profile_updated';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'source_added';--> statement-breakpoint
CREATE TABLE "chapter_briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chapter_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text,
	"key_points" text[],
	"reader_outcome" text,
	"must_include" text[],
	"must_avoid" text[],
	"opening_hook" text,
	"closing_transition" text,
	"target_word_count" integer,
	"tone_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chapter_briefs_chapter_id_unique" UNIQUE("chapter_id")
);
--> statement-breakpoint
CREATE TABLE "chapter_sections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chapter_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"sort_order" integer NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"content" text DEFAULT '' NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"target_word_count" integer,
	"status" "section_status" DEFAULT 'planned' NOT NULL,
	"generation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chapter_source_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chapter_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chapter_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chapter_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"source" "chapter_version_source" NOT NULL,
	"generation_id" uuid,
	"restored_from_version" integer,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "writing_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"person" "writing_person" DEFAULT 'second' NOT NULL,
	"formality" "writing_formality" DEFAULT 'conversational' NOT NULL,
	"humor" "writing_intensity" DEFAULT 'light' NOT NULL,
	"storytelling" "writing_intensity" DEFAULT 'moderate' NOT NULL,
	"data_use" "writing_intensity" DEFAULT 'light' NOT NULL,
	"reading_level" "reading_level" DEFAULT 'general' NOT NULL,
	"use_examples" boolean DEFAULT true NOT NULL,
	"use_analogies" boolean DEFAULT true NOT NULL,
	"use_action_prompts" boolean DEFAULT true NOT NULL,
	"default_chapter_word_target" integer DEFAULT 2000 NOT NULL,
	"style_notes" text,
	"avoid_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "writing_profiles_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
CREATE TABLE "project_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"source_type" "source_type" DEFAULT 'note' NOT NULL,
	"content" text NOT NULL,
	"attribution" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "manuscripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"outline_id" uuid,
	"outline_version" integer,
	"status" "manuscript_status" DEFAULT 'not-started' NOT NULL,
	"target_word_count" integer,
	"initialized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manuscripts_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
CREATE TABLE "manuscript_chapters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"outline_chapter_id" uuid,
	"chapter_number" integer NOT NULL,
	"sort_order" integer NOT NULL,
	"title" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"target_word_count" integer,
	"status" "chapter_status" DEFAULT 'not-started' NOT NULL,
	"summary" text,
	"current_version" integer DEFAULT 0 NOT NULL,
	"approved_at" timestamp with time zone,
	"last_generated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "ai_generations_pending_unique";--> statement-breakpoint
ALTER TABLE "ai_generations" ADD COLUMN "target_id" uuid;--> statement-breakpoint
ALTER TABLE "chapter_briefs" ADD CONSTRAINT "chapter_briefs_chapter_id_manuscript_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."manuscript_chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_briefs" ADD CONSTRAINT "chapter_briefs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_briefs" ADD CONSTRAINT "chapter_briefs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_sections" ADD CONSTRAINT "chapter_sections_chapter_id_manuscript_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."manuscript_chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_sections" ADD CONSTRAINT "chapter_sections_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_sections" ADD CONSTRAINT "chapter_sections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_sections" ADD CONSTRAINT "chapter_sections_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_source_links" ADD CONSTRAINT "chapter_source_links_chapter_id_manuscript_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."manuscript_chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_source_links" ADD CONSTRAINT "chapter_source_links_source_id_project_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."project_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_source_links" ADD CONSTRAINT "chapter_source_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_source_links" ADD CONSTRAINT "chapter_source_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_versions" ADD CONSTRAINT "chapter_versions_chapter_id_manuscript_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."manuscript_chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_versions" ADD CONSTRAINT "chapter_versions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_versions" ADD CONSTRAINT "chapter_versions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_versions" ADD CONSTRAINT "chapter_versions_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_profiles" ADD CONSTRAINT "writing_profiles_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_profiles" ADD CONSTRAINT "writing_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sources" ADD CONSTRAINT "project_sources_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sources" ADD CONSTRAINT "project_sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_outline_id_outlines_id_fk" FOREIGN KEY ("outline_id") REFERENCES "public"."outlines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_chapters" ADD CONSTRAINT "manuscript_chapters_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_chapters" ADD CONSTRAINT "manuscript_chapters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_chapters" ADD CONSTRAINT "manuscript_chapters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_chapters" ADD CONSTRAINT "manuscript_chapters_outline_chapter_id_outline_chapters_id_fk" FOREIGN KEY ("outline_chapter_id") REFERENCES "public"."outline_chapters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chapter_briefs_project_id_idx" ON "chapter_briefs" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "chapter_briefs_user_id_idx" ON "chapter_briefs" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_sections_chapter_sort_unique" ON "chapter_sections" USING btree ("chapter_id","sort_order");--> statement-breakpoint
CREATE INDEX "chapter_sections_project_id_idx" ON "chapter_sections" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "chapter_sections_user_id_idx" ON "chapter_sections" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_source_links_chapter_source_unique" ON "chapter_source_links" USING btree ("chapter_id","source_id");--> statement-breakpoint
CREATE INDEX "chapter_source_links_project_id_idx" ON "chapter_source_links" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "chapter_source_links_user_id_idx" ON "chapter_source_links" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_versions_chapter_version_unique" ON "chapter_versions" USING btree ("chapter_id","version");--> statement-breakpoint
CREATE INDEX "chapter_versions_project_id_idx" ON "chapter_versions" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "chapter_versions_user_id_idx" ON "chapter_versions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "project_sources_project_id_idx" ON "project_sources" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_sources_user_id_idx" ON "project_sources" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "manuscripts_user_id_idx" ON "manuscripts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "manuscript_chapters_manuscript_sort_unique" ON "manuscript_chapters" USING btree ("manuscript_id","sort_order");--> statement-breakpoint
CREATE INDEX "manuscript_chapters_project_id_idx" ON "manuscript_chapters" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "manuscript_chapters_user_id_idx" ON "manuscript_chapters" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ai_generations_target_idx" ON "ai_generations" USING btree ("target_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_generations_pending_unique" ON "ai_generations" USING btree ("project_id","kind",coalesce("target_id", "project_id")) WHERE "ai_generations"."status" = 'pending';