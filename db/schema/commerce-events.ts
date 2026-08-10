import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { commerceProviderEnum } from "./commerce-products";

/**
 * Where an event stands in processing. Terminal states: processed, ignored.
 * "failed" events keep their payload so an admin can retry; "needs_review"
 * is for events a processor understood but declined to act on automatically.
 */
export const commerceEventStatusEnum = pgEnum("commerce_event_status", [
  "received",
  "processing",
  "processed",
  "ignored",
  "failed",
  "needs_review",
]);

/**
 * Every verified webhook delivery, persisted BEFORE processing. This table
 * is the idempotency ledger and the replay/debug record in one:
 *
 * - `(provider, provider_event_id)` unique — a redelivered webhook hits the
 *   conflict, sees a terminal status, and returns success without acting
 *   twice.
 * - `payload_hash` — stable SHA-256 of the raw body, so a provider that
 *   reuses an event id with different content is detectable.
 * - `payload_json` — the REDACTED event payload (docs/whop-webhooks.md):
 *   card metadata, billing/shipping addresses, risk signals, and any
 *   secret-looking strings are stripped before storage. Only fields the
 *   processors and reconciliation actually read are retained. Signature
 *   verification happens before any row is written, so nothing here is
 *   unverified input.
 *
 * Rows are never deleted by processing logic; retention is an operational
 * decision documented in docs/privacy-data-minimization.md.
 */
export const commerceEvents = pgTable(
  "commerce_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: commerceProviderEnum("provider").notNull(),
    /** The provider's unique delivery/event id. */
    providerEventId: text("provider_event_id").notNull(),
    /** e.g. "payment.succeeded". Unknown types persist and are ignored safely. */
    eventType: text("event_type").notNull(),
    apiVersion: text("api_version"),
    /** The primary resource the event concerns (payment id, membership id…). */
    resourceId: text("resource_id"),
    payloadHash: text("payload_hash").notNull(),
    payloadJson: jsonb("payload_json").$type<unknown>(),
    processingStatus: commerceEventStatusEnum("processing_status")
      .notNull()
      .default("received"),
    attemptCount: integer("attempt_count").notNull().default(0),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    /** Safe error name/summary only — never a raw exception payload. */
    lastErrorMessage: text("last_error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("commerce_events_provider_event_unique").on(
      table.provider,
      table.providerEventId,
    ),
    index("commerce_events_type_idx").on(table.eventType),
    index("commerce_events_status_idx").on(table.processingStatus),
    index("commerce_events_resource_idx").on(table.resourceId),
    index("commerce_events_received_idx").on(table.receivedAt),
  ],
);

export type CommerceEventRow = typeof commerceEvents.$inferSelect;
export type NewCommerceEventRow = typeof commerceEvents.$inferInsert;
