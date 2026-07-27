import { date, integer, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * Per-user, per-calendar-month AI usage counter.
 *
 * A row is created lazily on a user's first generation of the month and
 * incremented atomically with a guarded UPDATE, so concurrent requests can
 * never push a user past their limit. History rows are retained for the
 * account usage page.
 */
export const aiUsagePeriods = pgTable(
  "ai_usage_periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** First day of the calendar month this row covers (UTC). */
    periodStart: date("period_start").notNull(),
    requestCount: integer("request_count").notNull().default(0),
    /** The limit that applied when the row was created — kept for history. */
    limitAtPeriodStart: integer("limit_at_period_start").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ai_usage_periods_user_period_unique").on(table.userId, table.periodStart),
  ],
);

export type AiUsagePeriod = typeof aiUsagePeriods.$inferSelect;
export type NewAiUsagePeriod = typeof aiUsagePeriods.$inferInsert;
