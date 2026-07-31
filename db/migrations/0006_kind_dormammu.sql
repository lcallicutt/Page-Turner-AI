CREATE TYPE "public"."export_mode" AS ENUM('draft', 'final');--> statement-breakpoint
CREATE TYPE "public"."export_status" AS ENUM('queued', 'processing', 'completed', 'failed', 'expired', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."export_type" AS ENUM('docx', 'pdf', 'manuscript-preview', 'plain-text', 'markdown');--> statement-breakpoint
CREATE TYPE "public"."export_validation_status" AS ENUM('not_run', 'passed', 'warnings', 'failed');--> statement-breakpoint
CREATE TYPE "public"."validation_severity" AS ENUM('info', 'warning', 'blocking');--> statement-breakpoint
CREATE TYPE "public"."validation_type" AS ENUM('missing-chapter', 'empty-content', 'invalid-heading', 'broken-internal-link', 'missing-font', 'malformed-document', 'unresolved-placeholder', 'invalid-page-size', 'invalid-margin', 'table-overflow', 'image-overflow', 'duplicate-toc-entry', 'missing-export-file', 'checksum-mismatch', 'blocking-finding', 'empty-file', 'invalid-archive', 'wrong-file-type', 'other');--> statement-breakpoint
CREATE TYPE "public"."text_alignment" AS ENUM('left', 'center', 'right');--> statement-breakpoint
CREATE TYPE "public"."chapter_start_style" AS ENUM('continuous', 'new-page', 'new-right-page');--> statement-breakpoint
CREATE TYPE "public"."page_number_position" AS ENUM('none', 'bottom-center', 'bottom-outside', 'top-outside');--> statement-breakpoint
CREATE TYPE "public"."trim_size" AS ENUM('ebook-reflowable', '5x8', '5.25x8', '5.5x8.5', '6x9', '7x10', '8.5x11', 'a4', 'custom');--> statement-breakpoint
CREATE TYPE "public"."editing_status" AS ENUM('not_started', 'reviewing', 'revisions_needed', 'ready', 'complete');--> statement-breakpoint
CREATE TYPE "public"."export_readiness_status" AS ENUM('not_ready', 'warnings', 'ready', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."formatting_status" AS ENUM('not_started', 'configuring', 'preview_ready', 'ready', 'invalid');--> statement-breakpoint
CREATE TYPE "public"."detection_method" AS ENUM('deterministic', 'ai', 'user');--> statement-breakpoint
CREATE TYPE "public"."finding_severity" AS ENUM('info', 'low', 'medium', 'high', 'blocking');--> statement-breakpoint
CREATE TYPE "public"."finding_status" AS ENUM('open', 'accepted', 'edited', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."finding_type" AS ENUM('unresolved-placeholder', 'repeated-phrase', 'repeated-concept', 'inconsistent-term', 'inconsistent-capitalization', 'missing-transition', 'weak-opening', 'weak-conclusion', 'missing-key-point', 'chapter-length-warning', 'reading-level-warning', 'tone-inconsistency', 'point-of-view-inconsistency', 'possible-grammar-issue', 'possible-clarity-issue', 'possible-flow-issue', 'unsupported-claim', 'source-needed', 'duplicate-heading', 'malformed-content', 'other');--> statement-breakpoint
CREATE TYPE "public"."review_run_status" AS ENUM('running', 'completed', 'partial', 'failed');--> statement-breakpoint
CREATE TYPE "public"."review_type" AS ENUM('deterministic-full', 'developmental', 'consistency', 'repetition', 'copyedit', 'tone', 'point-of-view', 'reading-level', 'clarity', 'flow', 'custom');--> statement-breakpoint
CREATE TYPE "public"."back_matter_type" AS ENUM('conclusion', 'action-plan', 'resources', 'glossary', 'notes', 'references', 'acknowledgments', 'author-bio', 'about-business', 'call-to-action', 'reader-review-request', 'next-steps', 'custom');--> statement-breakpoint
CREATE TYPE "public"."front_matter_type" AS ENUM('title-page', 'copyright', 'dedication', 'epigraph', 'disclaimer', 'foreword', 'preface', 'introduction', 'acknowledgments', 'custom');--> statement-breakpoint
CREATE TYPE "public"."page_number_style" AS ENUM('none', 'roman-lower', 'roman-upper', 'arabic');--> statement-breakpoint
CREATE TABLE "export_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"export_type" "export_type" NOT NULL,
	"export_mode" "export_mode" DEFAULT 'draft' NOT NULL,
	"status" "export_status" DEFAULT 'queued' NOT NULL,
	"format_profile_id" uuid,
	"format_profile_name" text,
	"manuscript_document_id" uuid,
	"manuscript_checksum" text,
	"file_name" text,
	"file_reference" text,
	"file_size" bigint,
	"checksum" text,
	"validation_status" "export_validation_status" DEFAULT 'not_run' NOT NULL,
	"validation_summary" text,
	"error_code" text,
	"error_message_safe" text,
	"file_deleted" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "export_validations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"export_job_id" uuid NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"validation_type" "validation_type" NOT NULL,
	"severity" "validation_severity" DEFAULT 'warning' NOT NULL,
	"message" text NOT NULL,
	"location_reference" text,
	"passed" boolean NOT NULL,
	"phase" text DEFAULT 'pre' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "format_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid,
	"profile_name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"preset_key" text,
	"trim_size" "trim_size" DEFAULT '6x9' NOT NULL,
	"page_width" real,
	"page_height" real,
	"top_margin" real DEFAULT 72 NOT NULL,
	"bottom_margin" real DEFAULT 72 NOT NULL,
	"inside_margin" real DEFAULT 90 NOT NULL,
	"outside_margin" real DEFAULT 72 NOT NULL,
	"body_font_family" text DEFAULT 'serif-default' NOT NULL,
	"heading_font_family" text DEFAULT 'sans-default' NOT NULL,
	"body_font_size" real DEFAULT 11 NOT NULL,
	"line_height" real DEFAULT 1.45 NOT NULL,
	"paragraph_spacing" real DEFAULT 0 NOT NULL,
	"paragraph_indent" real DEFAULT 18 NOT NULL,
	"chapter_start_style" "chapter_start_style" DEFAULT 'new-page' NOT NULL,
	"chapter_title_alignment" text_alignment DEFAULT 'left' NOT NULL,
	"page_number_position" "page_number_position" DEFAULT 'bottom-center' NOT NULL,
	"page_number_start" integer DEFAULT 1 NOT NULL,
	"header_style" text,
	"footer_style" text,
	"widow_orphan_control" boolean DEFAULT true NOT NULL,
	"include_running_headers" boolean DEFAULT false NOT NULL,
	"include_table_of_contents" boolean DEFAULT true NOT NULL,
	"include_hyperlinks" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "manuscript_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"document_version" integer NOT NULL,
	"content_structure" jsonb NOT NULL,
	"plain_text_content" text NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"checksum" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "manuscript_findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"chapter_id" uuid,
	"generation_id" uuid,
	"finding_type" "finding_type" NOT NULL,
	"severity" "finding_severity" DEFAULT 'low' NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"original_text" text,
	"suggested_text" text,
	"location_reference" text,
	"status" "finding_status" DEFAULT 'open' NOT NULL,
	"detection_method" "detection_method" NOT NULL,
	"confidence" integer,
	"requires_author_judgment" integer DEFAULT 0 NOT NULL,
	"resolved_at" timestamp with time zone,
	"dismissed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "manuscript_review_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"review_type" "review_type" NOT NULL,
	"provider" text,
	"model" text,
	"prompt_version" text,
	"chapter_scope" uuid[],
	"status" "review_run_status" DEFAULT 'running' NOT NULL,
	"finding_count" integer DEFAULT 0 NOT NULL,
	"batch_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"error_message_safe" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "manuscript_style_sheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"preferred_terms" jsonb,
	"prohibited_terms" jsonb,
	"capitalization_rules" jsonb,
	"hyphenation_rules" jsonb,
	"acronym_rules" jsonb,
	"number_style" text DEFAULT 'spell-out-under-ten' NOT NULL,
	"point_of_view" text DEFAULT 'second' NOT NULL,
	"contraction_preference" text DEFAULT 'use' NOT NULL,
	"heading_style" text DEFAULT 'title-case' NOT NULL,
	"custom_rules" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manuscript_style_sheets_manuscript_id_unique" UNIQUE("manuscript_id")
);
--> statement-breakpoint
CREATE TABLE "back_matter_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"item_type" "back_matter_type" NOT NULL,
	"title" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"sort_order" integer NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"include_in_toc" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "front_matter_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manuscript_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"item_type" "front_matter_type" NOT NULL,
	"title" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"sort_order" integer NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"include_in_toc" boolean DEFAULT false NOT NULL,
	"page_number_style" "page_number_style" DEFAULT 'roman-lower' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "manuscripts" ADD COLUMN "editing_status" "editing_status" DEFAULT 'not_started' NOT NULL;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD COLUMN "formatting_status" "formatting_status" DEFAULT 'not_started' NOT NULL;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD COLUMN "export_readiness_status" "export_readiness_status" DEFAULT 'not_ready' NOT NULL;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD COLUMN "current_format_profile_id" uuid;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD COLUMN "last_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD COLUMN "last_formatted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD COLUMN "last_exported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD COLUMN "unresolved_finding_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_format_profile_id_format_profiles_id_fk" FOREIGN KEY ("format_profile_id") REFERENCES "public"."format_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_manuscript_document_id_manuscript_documents_id_fk" FOREIGN KEY ("manuscript_document_id") REFERENCES "public"."manuscript_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_validations" ADD CONSTRAINT "export_validations_export_job_id_export_jobs_id_fk" FOREIGN KEY ("export_job_id") REFERENCES "public"."export_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_validations" ADD CONSTRAINT "export_validations_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_validations" ADD CONSTRAINT "export_validations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_validations" ADD CONSTRAINT "export_validations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "format_profiles" ADD CONSTRAINT "format_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "format_profiles" ADD CONSTRAINT "format_profiles_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_documents" ADD CONSTRAINT "manuscript_documents_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_documents" ADD CONSTRAINT "manuscript_documents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_documents" ADD CONSTRAINT "manuscript_documents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_findings" ADD CONSTRAINT "manuscript_findings_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_findings" ADD CONSTRAINT "manuscript_findings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_findings" ADD CONSTRAINT "manuscript_findings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_findings" ADD CONSTRAINT "manuscript_findings_chapter_id_manuscript_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."manuscript_chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_findings" ADD CONSTRAINT "manuscript_findings_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_review_runs" ADD CONSTRAINT "manuscript_review_runs_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_review_runs" ADD CONSTRAINT "manuscript_review_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_review_runs" ADD CONSTRAINT "manuscript_review_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_style_sheets" ADD CONSTRAINT "manuscript_style_sheets_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_style_sheets" ADD CONSTRAINT "manuscript_style_sheets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscript_style_sheets" ADD CONSTRAINT "manuscript_style_sheets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "back_matter_items" ADD CONSTRAINT "back_matter_items_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "back_matter_items" ADD CONSTRAINT "back_matter_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "back_matter_items" ADD CONSTRAINT "back_matter_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "front_matter_items" ADD CONSTRAINT "front_matter_items_manuscript_id_manuscripts_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."manuscripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "front_matter_items" ADD CONSTRAINT "front_matter_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "front_matter_items" ADD CONSTRAINT "front_matter_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "export_jobs_manuscript_created_idx" ON "export_jobs" USING btree ("manuscript_id","created_at");--> statement-breakpoint
CREATE INDEX "export_jobs_user_created_idx" ON "export_jobs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "export_jobs_status_idx" ON "export_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "export_jobs_project_idx" ON "export_jobs" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "export_validations_job_idx" ON "export_validations" USING btree ("export_job_id");--> statement-breakpoint
CREATE INDEX "export_validations_user_idx" ON "export_validations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "export_validations_manuscript_idx" ON "export_validations" USING btree ("manuscript_id");--> statement-breakpoint
CREATE INDEX "format_profiles_user_idx" ON "format_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "format_profiles_project_idx" ON "format_profiles" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "manuscript_documents_manuscript_idx" ON "manuscript_documents" USING btree ("manuscript_id","document_version");--> statement-breakpoint
CREATE INDEX "manuscript_documents_checksum_idx" ON "manuscript_documents" USING btree ("manuscript_id","checksum");--> statement-breakpoint
CREATE INDEX "manuscript_documents_user_idx" ON "manuscript_documents" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "manuscript_findings_manuscript_status_idx" ON "manuscript_findings" USING btree ("manuscript_id","status","severity");--> statement-breakpoint
CREATE INDEX "manuscript_findings_chapter_idx" ON "manuscript_findings" USING btree ("chapter_id","status");--> statement-breakpoint
CREATE INDEX "manuscript_findings_user_idx" ON "manuscript_findings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "manuscript_findings_project_idx" ON "manuscript_findings" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "manuscript_review_runs_manuscript_idx" ON "manuscript_review_runs" USING btree ("manuscript_id","created_at");--> statement-breakpoint
CREATE INDEX "manuscript_review_runs_user_idx" ON "manuscript_review_runs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "manuscript_style_sheets_user_idx" ON "manuscript_style_sheets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "manuscript_style_sheets_project_idx" ON "manuscript_style_sheets" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "back_matter_items_order_unique" ON "back_matter_items" USING btree ("manuscript_id","sort_order");--> statement-breakpoint
CREATE INDEX "back_matter_items_user_idx" ON "back_matter_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "back_matter_items_project_idx" ON "back_matter_items" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "front_matter_items_order_unique" ON "front_matter_items" USING btree ("manuscript_id","sort_order");--> statement-breakpoint
CREATE INDEX "front_matter_items_user_idx" ON "front_matter_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "front_matter_items_project_idx" ON "front_matter_items" USING btree ("project_id");