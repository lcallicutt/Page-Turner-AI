CREATE TYPE "public"."description_created_by" AS ENUM('user', 'ai', 'system');--> statement-breakpoint
CREATE TYPE "public"."description_status" AS ENUM('draft', 'reviewed', 'approved', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."description_type" AS ENUM('ebook', 'paperback', 'short', 'long', 'retailer', 'custom');--> statement-breakpoint
CREATE TYPE "public"."category_research_status" AS ENUM('idea', 'researched', 'shortlisted', 'selected', 'unavailable', 'outdated');--> statement-breakpoint
CREATE TYPE "public"."publishing_format" AS ENUM('ebook', 'paperback', 'hardcover');--> statement-breakpoint
CREATE TYPE "public"."publishing_readiness_status" AS ENUM('not_ready', 'warnings', 'ready', 'published');--> statement-breakpoint
CREATE TYPE "public"."publishing_status" AS ENUM('not_started', 'preparing', 'ready_for_upload', 'uploaded', 'in_review', 'live', 'update_needed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."keyword_set_status" AS ENUM('draft', 'reviewed', 'selected', 'archived');--> statement-breakpoint
CREATE TYPE "public"."keyword_source" AS ENUM('user', 'ai', 'reader-language', 'book-positioning', 'competitor-research', 'manual-research');--> statement-breakpoint
CREATE TYPE "public"."pricing_plan_status" AS ENUM('draft', 'reviewed', 'selected', 'outdated');--> statement-breakpoint
CREATE TYPE "public"."isbn_decision_status" AS ENUM('draft', 'decided', 'verified');--> statement-breakpoint
CREATE TYPE "public"."isbn_option" AS ENUM('not_required', 'free_platform_isbn', 'own_isbn', 'undecided');--> statement-breakpoint
CREATE TYPE "public"."requirement_verification_status" AS ENUM('verified', 'needs_review', 'outdated', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."checklist_status" AS ENUM('not_started', 'in_progress', 'completed', 'skipped', 'blocked', 'needs_recheck');--> statement-breakpoint
CREATE TYPE "public"."required_level" AS ENUM('required', 'recommended', 'optional', 'conditional');--> statement-breakpoint
CREATE TYPE "public"."publishing_event_type" AS ENUM('preparation_started', 'metadata_completed', 'export_selected', 'upload_started', 'upload_completed', 'preview_reviewed', 'proof_ordered', 'proof_received', 'corrections_required', 'resubmitted', 'listing_live', 'listing_verified', 'author_central_started', 'author_central_completed', 'listing_updated');--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'publishing_started';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'publishing_format_selected';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'publishing_metadata_completed';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'description_approved';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'keyword_set_selected';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'categories_shortlisted';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'pricing_plan_selected';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'isbn_decision_recorded';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'publishing_export_selected';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'file_readiness_verified';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'checklist_section_completed';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'upload_recorded';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'preview_reviewed';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'proof_ordered';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'proof_received';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'corrections_recorded';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'listing_live';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'listing_verified';--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'author_central_completed';--> statement-breakpoint
CREATE TABLE "author_central_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"task_key" text NOT NULL,
	"title" text NOT NULL,
	"status" "checklist_status" DEFAULT 'not_started' NOT NULL,
	"completed_at" timestamp with time zone,
	"notes" text,
	"external_url" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "book_descriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"description_type" "description_type" DEFAULT 'ebook' NOT NULL,
	"content" text NOT NULL,
	"plain_text_content" text NOT NULL,
	"character_count" integer DEFAULT 0 NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"status" "description_status" DEFAULT 'draft' NOT NULL,
	"generation_id" uuid,
	"created_by" "description_created_by" DEFAULT 'user' NOT NULL,
	"is_current" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "book_metadata" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"language" text DEFAULT 'English' NOT NULL,
	"book_title" text,
	"subtitle" text,
	"series_name" text,
	"series_number" integer,
	"edition_number" integer,
	"author_name" text,
	"contributors" jsonb,
	"publisher_name" text,
	"imprint_name" text,
	"publication_date" timestamp with time zone,
	"primary_audience" text,
	"minimum_reader_age" integer,
	"maximum_reader_age" integer,
	"adult_content_flag" boolean DEFAULT false NOT NULL,
	"public_domain_flag" boolean DEFAULT false NOT NULL,
	"ai_content_disclosure_notes" text,
	"metadata_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "category_research_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"marketplace" text DEFAULT 'amazon.com' NOT NULL,
	"format" "publishing_format" DEFAULT 'ebook' NOT NULL,
	"category_path" text NOT NULL,
	"category_identifier" text,
	"source_url" text,
	"rationale" text,
	"comparable_titles" text,
	"fit_notes" text,
	"research_status" "category_research_status" DEFAULT 'idea' NOT NULL,
	"selected" integer DEFAULT 0 NOT NULL,
	"last_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "publishing_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"formats" "publishing_format"[] DEFAULT '{}' NOT NULL,
	"primary_marketplace" text DEFAULT 'amazon.com' NOT NULL,
	"publishing_status" "publishing_status" DEFAULT 'not_started' NOT NULL,
	"readiness_status" "publishing_readiness_status" DEFAULT 'not_ready' NOT NULL,
	"selected_export_id" uuid,
	"manuscript_verified_at" timestamp with time zone,
	"cover_verified_at" timestamp with time zone,
	"metadata_completed_at" timestamp with time zone,
	"checklist_completed_at" timestamp with time zone,
	"planned_publish_date" timestamp with time zone,
	"actual_publish_date" timestamp with time zone,
	"live_listing_url" text,
	"author_central_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keyword_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"keyword_set_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"phrase" text NOT NULL,
	"intent" text,
	"source" "keyword_source" DEFAULT 'user' NOT NULL,
	"rationale" text,
	"relevance_score" integer,
	"specificity_score" integer,
	"competition_notes" text,
	"prohibited_risk" text,
	"selected" integer DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keyword_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"set_name" text NOT NULL,
	"format" "publishing_format" DEFAULT 'ebook' NOT NULL,
	"marketplace" text DEFAULT 'amazon.com' NOT NULL,
	"status" "keyword_set_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pricing_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"format" "publishing_format" DEFAULT 'ebook' NOT NULL,
	"marketplace" text DEFAULT 'amazon.com' NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"plan_name" text DEFAULT 'Standard price' NOT NULL,
	"list_price" real,
	"estimated_delivery_cost" real,
	"estimated_print_cost" real,
	"estimated_royalty_rate" real,
	"estimated_royalty_amount" real,
	"minimum_price_reference" real,
	"maximum_price_reference" real,
	"calculation_version" text DEFAULT 'pricing-v1' NOT NULL,
	"assumptions" jsonb,
	"status" "pricing_plan_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "isbn_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"format" "publishing_format" NOT NULL,
	"isbn_option" "isbn_option" DEFAULT 'undecided' NOT NULL,
	"isbn_value" text,
	"provider" text,
	"ownership_name" text,
	"decision_notes" text,
	"status" "isbn_decision_status" DEFAULT 'draft' NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "publishing_requirement_references" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requirement_key" text NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"marketplace" text DEFAULT 'amazon.com' NOT NULL,
	"format" text DEFAULT 'all' NOT NULL,
	"summary" text NOT NULL,
	"official_source_url" text NOT NULL,
	"last_verified_at" timestamp with time zone,
	"verification_status" "requirement_verification_status" DEFAULT 'needs_review' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "publishing_checklist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"checklist_key" text NOT NULL,
	"section" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"format" text DEFAULT 'all' NOT NULL,
	"status" "checklist_status" DEFAULT 'not_started' NOT NULL,
	"required_level" "required_level" DEFAULT 'recommended' NOT NULL,
	"due_date" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	"evidence_url" text,
	"evidence_note" text,
	"requirement_reference_id" uuid,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "publishing_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"event_type" "publishing_event_type" NOT NULL,
	"event_date" timestamp with time zone NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"external_url" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listing_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"marketplace" text DEFAULT 'amazon.com' NOT NULL,
	"listing_url" text,
	"asin_or_identifier" text,
	"title_verified" integer DEFAULT 0 NOT NULL,
	"subtitle_verified" integer DEFAULT 0 NOT NULL,
	"author_verified" integer DEFAULT 0 NOT NULL,
	"description_verified" integer DEFAULT 0 NOT NULL,
	"cover_verified" integer DEFAULT 0 NOT NULL,
	"price_verified" integer DEFAULT 0 NOT NULL,
	"format_verified" integer DEFAULT 0 NOT NULL,
	"categories_verified" integer DEFAULT 0 NOT NULL,
	"sample_verified" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "author_central_tasks" ADD CONSTRAINT "author_central_tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "author_central_tasks" ADD CONSTRAINT "author_central_tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_descriptions" ADD CONSTRAINT "book_descriptions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_descriptions" ADD CONSTRAINT "book_descriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_descriptions" ADD CONSTRAINT "book_descriptions_generation_id_ai_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."ai_generations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD CONSTRAINT "book_metadata_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD CONSTRAINT "book_metadata_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_research_items" ADD CONSTRAINT "category_research_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_research_items" ADD CONSTRAINT "category_research_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publishing_profiles" ADD CONSTRAINT "publishing_profiles_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publishing_profiles" ADD CONSTRAINT "publishing_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publishing_profiles" ADD CONSTRAINT "publishing_profiles_selected_export_id_export_jobs_id_fk" FOREIGN KEY ("selected_export_id") REFERENCES "public"."export_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_candidates" ADD CONSTRAINT "keyword_candidates_keyword_set_id_keyword_sets_id_fk" FOREIGN KEY ("keyword_set_id") REFERENCES "public"."keyword_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_candidates" ADD CONSTRAINT "keyword_candidates_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_candidates" ADD CONSTRAINT "keyword_candidates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_sets" ADD CONSTRAINT "keyword_sets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_sets" ADD CONSTRAINT "keyword_sets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_plans" ADD CONSTRAINT "pricing_plans_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_plans" ADD CONSTRAINT "pricing_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "isbn_decisions" ADD CONSTRAINT "isbn_decisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "isbn_decisions" ADD CONSTRAINT "isbn_decisions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publishing_checklist_items" ADD CONSTRAINT "publishing_checklist_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publishing_checklist_items" ADD CONSTRAINT "publishing_checklist_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publishing_checklist_items" ADD CONSTRAINT "publishing_checklist_items_requirement_reference_id_publishing_requirement_references_id_fk" FOREIGN KEY ("requirement_reference_id") REFERENCES "public"."publishing_requirement_references"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publishing_events" ADD CONSTRAINT "publishing_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publishing_events" ADD CONSTRAINT "publishing_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_verifications" ADD CONSTRAINT "listing_verifications_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_verifications" ADD CONSTRAINT "listing_verifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "author_central_tasks_key_unique" ON "author_central_tasks" USING btree ("project_id","task_key");--> statement-breakpoint
CREATE INDEX "author_central_tasks_user_idx" ON "author_central_tasks" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "book_descriptions_project_idx" ON "book_descriptions" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "book_descriptions_user_idx" ON "book_descriptions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "book_descriptions_version_unique" ON "book_descriptions" USING btree ("project_id","description_type","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX "book_metadata_project_unique" ON "book_metadata" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "book_metadata_user_idx" ON "book_metadata" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "category_research_project_idx" ON "category_research_items" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "category_research_user_idx" ON "category_research_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "category_research_status_idx" ON "category_research_items" USING btree ("research_status");--> statement-breakpoint
CREATE UNIQUE INDEX "publishing_profiles_project_unique" ON "publishing_profiles" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "publishing_profiles_user_idx" ON "publishing_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "publishing_profiles_status_idx" ON "publishing_profiles" USING btree ("publishing_status");--> statement-breakpoint
CREATE INDEX "keyword_candidates_set_idx" ON "keyword_candidates" USING btree ("keyword_set_id");--> statement-breakpoint
CREATE INDEX "keyword_candidates_project_idx" ON "keyword_candidates" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "keyword_candidates_user_idx" ON "keyword_candidates" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "keyword_sets_project_idx" ON "keyword_sets" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "keyword_sets_user_idx" ON "keyword_sets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "pricing_plans_project_idx" ON "pricing_plans" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "pricing_plans_user_idx" ON "pricing_plans" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "isbn_decisions_project_format_unique" ON "isbn_decisions" USING btree ("project_id","format");--> statement-breakpoint
CREATE INDEX "isbn_decisions_user_idx" ON "isbn_decisions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "publishing_requirements_key_version_unique" ON "publishing_requirement_references" USING btree ("requirement_key","version");--> statement-breakpoint
CREATE INDEX "publishing_requirements_category_idx" ON "publishing_requirement_references" USING btree ("category");--> statement-breakpoint
CREATE UNIQUE INDEX "publishing_checklist_key_unique" ON "publishing_checklist_items" USING btree ("project_id","checklist_key");--> statement-breakpoint
CREATE INDEX "publishing_checklist_project_idx" ON "publishing_checklist_items" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "publishing_checklist_user_idx" ON "publishing_checklist_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "publishing_checklist_status_idx" ON "publishing_checklist_items" USING btree ("status");--> statement-breakpoint
CREATE INDEX "publishing_events_project_idx" ON "publishing_events" USING btree ("project_id","event_date");--> statement-breakpoint
CREATE INDEX "publishing_events_user_idx" ON "publishing_events" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "listing_verifications_project_marketplace_unique" ON "listing_verifications" USING btree ("project_id","marketplace");--> statement-breakpoint
CREATE INDEX "listing_verifications_user_idx" ON "listing_verifications" USING btree ("user_id");