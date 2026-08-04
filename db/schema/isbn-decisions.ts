import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { publishingFormatEnum } from "./publishing-profiles";
import { projects } from "./projects";
import { users } from "./users";

export const isbnOptionEnum = pgEnum("isbn_option", [
  "not_required",
  "free_platform_isbn",
  "own_isbn",
  "undecided",
]);

export const isbnDecisionStatusEnum = pgEnum("isbn_decision_status", [
  "draft",
  "decided",
  "verified",
]);

/**
 * The author's ISBN decision, one per (project, format).
 *
 * A record of a decision — the product never purchases, registers, or
 * validates an ISBN. `verified_at` means the author confirmed the value
 * against their own records on that date; it is their verification, not
 * ours, and the status only reaches `verified` because they said so.
 */
export const isbnDecisions = pgTable(
  "isbn_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    format: publishingFormatEnum("format").notNull(),
    isbnOption: isbnOptionEnum("isbn_option").notNull().default("undecided"),
    isbnValue: text("isbn_value"),
    provider: text("provider"),
    ownershipName: text("ownership_name"),
    decisionNotes: text("decision_notes"),
    status: isbnDecisionStatusEnum("status").notNull().default("draft"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("isbn_decisions_project_format_unique").on(table.projectId, table.format),
    index("isbn_decisions_user_idx").on(table.userId),
  ],
);

export type IsbnDecision = typeof isbnDecisions.$inferSelect;
export type NewIsbnDecision = typeof isbnDecisions.$inferInsert;
