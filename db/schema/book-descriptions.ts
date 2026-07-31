import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { aiGenerations } from "./ai-generations";
import { projects } from "./projects";
import { users } from "./users";

export const descriptionTypeEnum = pgEnum("description_type", [
  "ebook",
  "paperback",
  "short",
  "long",
  "retailer",
  "custom",
]);

export const descriptionStatusEnum = pgEnum("description_status", [
  "draft",
  "reviewed",
  "approved",
  "superseded",
]);

/** Who wrote this version. AI drafts stay drafts until a person approves. */
export const descriptionCreatedByEnum = pgEnum("description_created_by", [
  "user",
  "ai",
  "system",
]);

/**
 * Book description versions — append-only, like chapter versions.
 *
 * Every generation and every meaningful edit is a new row, so an author
 * can compare and go back. `is_current` marks at most one row per
 * (project, type) as the one the workspace edits; approval is a status,
 * not a deletion — superseded versions stay readable.
 *
 * `generation_id` records which AI request produced an AI draft, for the
 * same audit reason everywhere else: an author should be able to see what
 * they were charged for and what it produced.
 */
export const bookDescriptions = pgTable(
  "book_descriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    descriptionType: descriptionTypeEnum("description_type").notNull().default("ebook"),
    /** The stored rich-text subset; sanitized on every write. */
    content: text("content").notNull(),
    plainTextContent: text("plain_text_content").notNull(),
    characterCount: integer("character_count").notNull().default(0),
    wordCount: integer("word_count").notNull().default(0),
    status: descriptionStatusEnum("status").notNull().default("draft"),
    generationId: uuid("generation_id").references(() => aiGenerations.id, {
      onDelete: "set null",
    }),
    createdBy: descriptionCreatedByEnum("created_by").notNull().default("user"),
    isCurrent: integer("is_current").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("book_descriptions_project_idx").on(table.projectId),
    index("book_descriptions_user_idx").on(table.userId),
    uniqueIndex("book_descriptions_version_unique").on(
      table.projectId,
      table.descriptionType,
      table.versionNumber,
    ),
  ],
);

export type BookDescription = typeof bookDescriptions.$inferSelect;
export type NewBookDescription = typeof bookDescriptions.$inferInsert;
