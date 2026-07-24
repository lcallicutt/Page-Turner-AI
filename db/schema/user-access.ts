import {
  boolean,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";

export const accessLevelEnum = pgEnum("access_level", ["free", "founder"]);

export const userAccess = pgTable(
  "user_access",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessLevel: accessLevelEnum("access_level").notNull().default("free"),
    founderStatus: boolean("founder_status").notNull().default(false),
    aiMonthlyLimit: integer("ai_monthly_limit").notNull().default(0),
    aiUsageCurrentPeriod: integer("ai_usage_current_period").notNull().default(0),
    accessStartedAt: timestamp("access_started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("user_access_user_id_unique").on(table.userId)],
);

export type UserAccess = typeof userAccess.$inferSelect;
export type NewUserAccess = typeof userAccess.$inferInsert;
