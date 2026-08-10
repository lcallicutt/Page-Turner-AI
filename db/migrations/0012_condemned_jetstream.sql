CREATE TYPE "public"."ai_credit_source" AS ENUM('monthly_allowance', 'purchase', 'admin', 'promotion', 'adjustment', 'refund_reversal');--> statement-breakpoint
CREATE TYPE "public"."commerce_actor_type" AS ENUM('webhook', 'system', 'user', 'admin', 'reconciliation');--> statement-breakpoint
CREATE TYPE "public"."commerce_match_method" AS ENUM('verified_email', 'manual_claim', 'admin', 'existing_mapping');--> statement-breakpoint
CREATE TYPE "public"."commerce_match_status" AS ENUM('unmatched', 'matched', 'needs_review', 'conflict', 'detached');--> statement-breakpoint
CREATE TYPE "public"."commerce_event_status" AS ENUM('received', 'processing', 'processed', 'ignored', 'failed', 'needs_review');--> statement-breakpoint
CREATE TYPE "public"."commerce_membership_status" AS ENUM('active', 'inactive', 'canceled', 'past_due', 'deactivated', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."commerce_billing_type" AS ENUM('one_time', 'recurring', 'usage', 'free', 'manual');--> statement-breakpoint
CREATE TYPE "public"."commerce_product_type" AS ENUM('software_access', 'subscription', 'ai_credit_pack', 'manual');--> statement-breakpoint
CREATE TYPE "public"."commerce_provider" AS ENUM('whop', 'stripe', 'manual', 'promotion', 'admin');--> statement-breakpoint
CREATE TYPE "public"."commerce_purchase_status" AS ENUM('pending', 'succeeded', 'failed', 'refunded', 'partially_refunded', 'disputed', 'reversed');--> statement-breakpoint
CREATE TYPE "public"."reconciliation_run_status" AS ENUM('running', 'completed', 'completed_with_warnings', 'failed');--> statement-breakpoint
CREATE TYPE "public"."entitlement_source_type" AS ENUM('purchase', 'membership', 'admin', 'promotion', 'legacy', 'manual');--> statement-breakpoint
CREATE TYPE "public"."entitlement_status" AS ENUM('active', 'inactive', 'revoked', 'expired', 'pending');--> statement-breakpoint
CREATE TABLE "ai_credit_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clerk_user_id" text NOT NULL,
	"source_type" "ai_credit_source" NOT NULL,
	"source_id" uuid,
	"credit_delta" integer NOT NULL,
	"credit_unit" text DEFAULT 'generation' NOT NULL,
	"reason" text NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commerce_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_type" "commerce_actor_type" NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text,
	"safe_summary" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commerce_customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" "commerce_provider" NOT NULL,
	"provider_customer_id" text NOT NULL,
	"email_normalized" text,
	"display_name" text,
	"clerk_user_id" text,
	"match_status" "commerce_match_status" DEFAULT 'unmatched' NOT NULL,
	"matched_at" timestamp with time zone,
	"match_method" "commerce_match_method",
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commerce_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" "commerce_provider" NOT NULL,
	"provider_event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"api_version" text,
	"resource_id" text,
	"payload_hash" text NOT NULL,
	"payload_json" jsonb,
	"processing_status" "commerce_event_status" DEFAULT 'received' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"last_error_code" text,
	"last_error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commerce_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" "commerce_provider" NOT NULL,
	"provider_membership_id" text NOT NULL,
	"commerce_customer_id" uuid,
	"commerce_product_id" uuid,
	"clerk_user_id" text,
	"status" "commerce_membership_status" DEFAULT 'unknown' NOT NULL,
	"provider_status" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"cancel_at_period_end" integer DEFAULT 0 NOT NULL,
	"deactivated_at" timestamp with time zone,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commerce_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" "commerce_provider" NOT NULL,
	"provider_product_id" text NOT NULL,
	"provider_plan_id" text,
	"internal_key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"product_type" "commerce_product_type" NOT NULL,
	"billing_type" "commerce_billing_type" NOT NULL,
	"currency" text DEFAULT 'usd' NOT NULL,
	"amount_minor" integer DEFAULT 0 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"grants_entitlement_key" text,
	"metadata" jsonb,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commerce_purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" "commerce_provider" NOT NULL,
	"provider_payment_id" text NOT NULL,
	"provider_customer_id" text,
	"commerce_customer_id" uuid,
	"commerce_product_id" uuid,
	"provider_product_id" text,
	"provider_plan_id" text,
	"clerk_user_id" text,
	"status" "commerce_purchase_status" DEFAULT 'pending' NOT NULL,
	"amount_minor" integer DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'usd' NOT NULL,
	"billing_type" "commerce_billing_type" DEFAULT 'one_time' NOT NULL,
	"purchased_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"disputed_at" timestamp with time zone,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commerce_reconciliation_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"resource_type" text NOT NULL,
	"provider_resource_id" text NOT NULL,
	"local_resource_id" uuid,
	"status" text NOT NULL,
	"action" text DEFAULT 'none' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commerce_reconciliation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" "commerce_provider" NOT NULL,
	"status" "reconciliation_run_status" DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"records_checked" integer DEFAULT 0 NOT NULL,
	"records_changed" integer DEFAULT 0 NOT NULL,
	"errors_count" integer DEFAULT 0 NOT NULL,
	"summary" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlement_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entitlement_key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"feature_flags" jsonb,
	"default_ai_allowance" integer DEFAULT 0 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clerk_user_id" text NOT NULL,
	"entitlement_key" text NOT NULL,
	"source_type" "entitlement_source_type" NOT NULL,
	"source_id" uuid,
	"source_provider" "commerce_provider",
	"status" "entitlement_status" DEFAULT 'pending' NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revocation_reason" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commerce_memberships" ADD CONSTRAINT "commerce_memberships_commerce_customer_id_commerce_customers_id_fk" FOREIGN KEY ("commerce_customer_id") REFERENCES "public"."commerce_customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commerce_memberships" ADD CONSTRAINT "commerce_memberships_commerce_product_id_commerce_products_id_fk" FOREIGN KEY ("commerce_product_id") REFERENCES "public"."commerce_products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commerce_purchases" ADD CONSTRAINT "commerce_purchases_commerce_customer_id_commerce_customers_id_fk" FOREIGN KEY ("commerce_customer_id") REFERENCES "public"."commerce_customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commerce_purchases" ADD CONSTRAINT "commerce_purchases_commerce_product_id_commerce_products_id_fk" FOREIGN KEY ("commerce_product_id") REFERENCES "public"."commerce_products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commerce_reconciliation_items" ADD CONSTRAINT "commerce_reconciliation_items_run_id_commerce_reconciliation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."commerce_reconciliation_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_credit_ledger_user_idx" ON "ai_credit_ledger" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE INDEX "ai_credit_ledger_source_idx" ON "ai_credit_ledger" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "ai_credit_ledger_expires_idx" ON "ai_credit_ledger" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "commerce_audit_events_action_idx" ON "commerce_audit_events" USING btree ("action");--> statement-breakpoint
CREATE INDEX "commerce_audit_events_target_idx" ON "commerce_audit_events" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "commerce_audit_events_created_idx" ON "commerce_audit_events" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_customers_provider_customer_unique" ON "commerce_customers" USING btree ("provider","provider_customer_id");--> statement-breakpoint
CREATE INDEX "commerce_customers_email_idx" ON "commerce_customers" USING btree ("email_normalized");--> statement-breakpoint
CREATE INDEX "commerce_customers_clerk_idx" ON "commerce_customers" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE INDEX "commerce_customers_status_idx" ON "commerce_customers" USING btree ("match_status");--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_events_provider_event_unique" ON "commerce_events" USING btree ("provider","provider_event_id");--> statement-breakpoint
CREATE INDEX "commerce_events_type_idx" ON "commerce_events" USING btree ("event_type");--> statement-breakpoint
CREATE INDEX "commerce_events_status_idx" ON "commerce_events" USING btree ("processing_status");--> statement-breakpoint
CREATE INDEX "commerce_events_resource_idx" ON "commerce_events" USING btree ("resource_id");--> statement-breakpoint
CREATE INDEX "commerce_events_received_idx" ON "commerce_events" USING btree ("received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_memberships_provider_membership_unique" ON "commerce_memberships" USING btree ("provider","provider_membership_id");--> statement-breakpoint
CREATE INDEX "commerce_memberships_customer_idx" ON "commerce_memberships" USING btree ("commerce_customer_id");--> statement-breakpoint
CREATE INDEX "commerce_memberships_product_idx" ON "commerce_memberships" USING btree ("commerce_product_id");--> statement-breakpoint
CREATE INDEX "commerce_memberships_clerk_idx" ON "commerce_memberships" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE INDEX "commerce_memberships_status_idx" ON "commerce_memberships" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_products_provider_product_unique" ON "commerce_products" USING btree ("provider","provider_product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_products_internal_key_unique" ON "commerce_products" USING btree ("internal_key");--> statement-breakpoint
CREATE INDEX "commerce_products_entitlement_idx" ON "commerce_products" USING btree ("grants_entitlement_key");--> statement-breakpoint
CREATE UNIQUE INDEX "commerce_purchases_provider_payment_unique" ON "commerce_purchases" USING btree ("provider","provider_payment_id");--> statement-breakpoint
CREATE INDEX "commerce_purchases_customer_idx" ON "commerce_purchases" USING btree ("commerce_customer_id");--> statement-breakpoint
CREATE INDEX "commerce_purchases_product_idx" ON "commerce_purchases" USING btree ("commerce_product_id");--> statement-breakpoint
CREATE INDEX "commerce_purchases_clerk_idx" ON "commerce_purchases" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE INDEX "commerce_purchases_status_idx" ON "commerce_purchases" USING btree ("status");--> statement-breakpoint
CREATE INDEX "commerce_reconciliation_items_run_idx" ON "commerce_reconciliation_items" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "commerce_reconciliation_items_status_idx" ON "commerce_reconciliation_items" USING btree ("status");--> statement-breakpoint
CREATE INDEX "commerce_reconciliation_runs_provider_idx" ON "commerce_reconciliation_runs" USING btree ("provider");--> statement-breakpoint
CREATE INDEX "commerce_reconciliation_runs_started_idx" ON "commerce_reconciliation_runs" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "entitlement_definitions_key_unique" ON "entitlement_definitions" USING btree ("entitlement_key");--> statement-breakpoint
CREATE UNIQUE INDEX "entitlements_user_key_unique" ON "entitlements" USING btree ("clerk_user_id","entitlement_key");--> statement-breakpoint
CREATE INDEX "entitlements_user_idx" ON "entitlements" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE INDEX "entitlements_key_idx" ON "entitlements" USING btree ("entitlement_key");--> statement-breakpoint
CREATE INDEX "entitlements_status_idx" ON "entitlements" USING btree ("status");--> statement-breakpoint
CREATE INDEX "entitlements_source_idx" ON "entitlements" USING btree ("source_type","source_id");