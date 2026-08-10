import { index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Who performed an audited commerce action. */
export const commerceActorTypeEnum = pgEnum("commerce_actor_type", [
  "webhook",
  "system",
  "user",
  "admin",
  "reconciliation",
]);

/**
 * Append-only operational audit trail for everything that changes commerce
 * or entitlement state: webhook processing outcomes, entitlement grants and
 * revocations, purchase claims, admin actions (with their stated reason),
 * reconciliation repairs.
 *
 * `safe_summary` is exactly that — a human-readable sentence containing
 * provider ids and local ids at most. Never API keys, webhook secrets,
 * card/bank/tax data, or raw payloads; those live nowhere in this table by
 * construction (processors compose the summary from known-safe fields).
 */
export const commerceAuditEvents = pgTable(
  "commerce_audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorType: commerceActorTypeEnum("actor_type").notNull(),
    /** Clerk user id for user/admin actors; event id for webhook actors. */
    actorId: text("actor_id"),
    /** e.g. "entitlement.granted", "purchase.claimed", "event.retried". */
    action: text("action").notNull(),
    /** e.g. "entitlement", "purchase", "customer", "event". */
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    safeSummary: text("safe_summary").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("commerce_audit_events_action_idx").on(table.action),
    index("commerce_audit_events_target_idx").on(table.targetType, table.targetId),
    index("commerce_audit_events_created_idx").on(table.createdAt),
  ],
);

export type CommerceAuditEventRow = typeof commerceAuditEvents.$inferSelect;
export type NewCommerceAuditEventRow = typeof commerceAuditEvents.$inferInsert;
