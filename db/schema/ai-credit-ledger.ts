import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Where extra AI credits came from. */
export const aiCreditSourceEnum = pgEnum("ai_credit_source", [
  "monthly_allowance",
  "purchase",
  "admin",
  "promotion",
  "adjustment",
  "refund_reversal",
]);

/**
 * Append-only ledger of AI credit adjustments ON TOP of the entitlement's
 * monthly allowance. The existing ai_usage_periods counter remains the
 * usage system of record; this ledger only ADDS capacity: the usage
 * service sums non-expired positive/negative deltas for the current period
 * into the effective limit (docs/ai-allowance-commerce.md).
 *
 * Rows are never updated or deleted — a correction is a new row with the
 * opposite delta ("adjustment" / "refund_reversal"). No Whop AI-credit
 * product exists yet; "purchase" rows arrive when one does, through the
 * same commerce pipeline as everything else.
 */
export const aiCreditLedger = pgTable(
  "ai_credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clerkUserId: text("clerk_user_id").notNull(),
    sourceType: aiCreditSourceEnum("source_type").notNull(),
    /** Local id of the granting record (purchase id, admin action id…). */
    sourceId: uuid("source_id"),
    /** Signed number of credits. Positive grants, negative corrects. */
    creditDelta: integer("credit_delta").notNull(),
    /** Unit of the delta. Only "generation" exists today. */
    creditUnit: text("credit_unit").notNull().default("generation"),
    reason: text("reason").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("ai_credit_ledger_user_idx").on(table.clerkUserId),
    index("ai_credit_ledger_source_idx").on(table.sourceType, table.sourceId),
    index("ai_credit_ledger_expires_idx").on(table.expiresAt),
  ],
);

export type AiCreditLedgerRow = typeof aiCreditLedger.$inferSelect;
export type NewAiCreditLedgerRow = typeof aiCreditLedger.$inferInsert;
