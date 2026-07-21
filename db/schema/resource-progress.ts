import {
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";

export const resourceStatusEnum = pgEnum("resource_status", [
  "not_started",
  "in_progress",
  "completed",
]);

export const resourceProgress = pgTable(
  "resource_progress",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    resourceKey: text("resource_key").notNull(),
    status: resourceStatusEnum("status").notNull().default("not_started"),
    completionPercentage: integer("completion_percentage").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("resource_progress_user_resource_unique").on(table.userId, table.resourceKey),
  ],
);

export type ResourceProgress = typeof resourceProgress.$inferSelect;
export type NewResourceProgress = typeof resourceProgress.$inferInsert;
