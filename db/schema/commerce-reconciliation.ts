import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { commerceProviderEnum } from "./commerce-products";

export const reconciliationRunStatusEnum = pgEnum("reconciliation_run_status", [
  "running",
  "completed",
  "completed_with_warnings",
  "failed",
]);

/**
 * One admin-triggered comparison of local commerce state against the
 * provider. Webhooks are fast notifications, not the correctness
 * mechanism — reconciliation is how drift (missed events, out-of-order
 * deliveries, provider-side changes) gets found and repaired. Runs are
 * safe to repeat: every repair is an idempotent upsert keyed by provider
 * ids, so a second run over the same state changes nothing.
 */
export const commerceReconciliationRuns = pgTable(
  "commerce_reconciliation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: commerceProviderEnum("provider").notNull(),
    status: reconciliationRunStatusEnum("status").notNull().default("running"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    recordsChecked: integer("records_checked").notNull().default(0),
    recordsChanged: integer("records_changed").notNull().default(0),
    errorsCount: integer("errors_count").notNull().default(0),
    /** Human-readable outcome summary. Safe text only — no payloads. */
    summary: text("summary"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("commerce_reconciliation_runs_provider_idx").on(table.provider),
    index("commerce_reconciliation_runs_started_idx").on(table.startedAt),
  ],
);

/**
 * One record examined by a reconciliation run: what was compared, what was
 * found, and what (if anything) was done about it.
 */
export const commerceReconciliationItems = pgTable(
  "commerce_reconciliation_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => commerceReconciliationRuns.id, { onDelete: "cascade" }),
    /** e.g. "purchase", "membership", "customer", "entitlement", "product". */
    resourceType: text("resource_type").notNull(),
    providerResourceId: text("provider_resource_id").notNull(),
    localResourceId: uuid("local_resource_id"),
    /** e.g. "in_sync", "drift_found", "missing_local", "orphan_local", "error". */
    status: text("status").notNull(),
    /** e.g. "none", "created", "updated", "flagged_for_review". */
    action: text("action").notNull().default("none"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("commerce_reconciliation_items_run_idx").on(table.runId),
    index("commerce_reconciliation_items_status_idx").on(table.status),
  ],
);

export type ReconciliationRunRow = typeof commerceReconciliationRuns.$inferSelect;
export type NewReconciliationRunRow = typeof commerceReconciliationRuns.$inferInsert;
export type ReconciliationItemRow = typeof commerceReconciliationItems.$inferSelect;
export type NewReconciliationItemRow = typeof commerceReconciliationItems.$inferInsert;
