import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { manuscripts } from "./manuscripts";
import { projects } from "./projects";
import { users } from "./users";

/** The pages that come before chapter one. */
export const frontMatterTypeEnum = pgEnum("front_matter_type", [
  "title-page",
  "copyright",
  "dedication",
  "epigraph",
  "disclaimer",
  "foreword",
  "preface",
  "introduction",
  "acknowledgments",
  "custom",
]);

/** The pages that come after the last chapter. */
export const backMatterTypeEnum = pgEnum("back_matter_type", [
  "conclusion",
  "action-plan",
  "resources",
  "glossary",
  "notes",
  "references",
  "acknowledgments",
  "author-bio",
  "about-business",
  "call-to-action",
  "reader-review-request",
  "next-steps",
  "custom",
]);

/** How a front-matter section numbers its pages. */
export const pageNumberStyleEnum = pgEnum("page_number_style", [
  "none",
  "roman-lower",
  "roman-upper",
  "arabic",
]);

/**
 * Front matter: title page, copyright, dedication, and the rest.
 *
 * Items are stored whether or not they are enabled, so an author can turn
 * a dedication off before an export and back on afterwards without
 * retyping it. Only enabled items reach assembly.
 *
 * `content` is the same sanitized rich-text subset chapters use — the
 * renderers and the sanitizer do not need a second grammar to understand.
 */
export const frontMatterItems = pgTable(
  "front_matter_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    manuscriptId: uuid("manuscript_id")
      .notNull()
      .references(() => manuscripts.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemType: frontMatterTypeEnum("item_type").notNull(),
    title: text("title").notNull(),
    content: text("content").notNull().default(""),
    sortOrder: integer("sort_order").notNull(),
    isEnabled: boolean("is_enabled").notNull().default(true),
    includeInToc: boolean("include_in_toc").notNull().default(false),
    pageNumberStyle: pageNumberStyleEnum("page_number_style").notNull().default("roman-lower"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("front_matter_items_order_unique").on(table.manuscriptId, table.sortOrder),
    index("front_matter_items_user_idx").on(table.userId),
    index("front_matter_items_project_idx").on(table.projectId),
  ],
);

/** Back matter: conclusion, resources, author bio, and the rest. */
export const backMatterItems = pgTable(
  "back_matter_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    manuscriptId: uuid("manuscript_id")
      .notNull()
      .references(() => manuscripts.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemType: backMatterTypeEnum("item_type").notNull(),
    title: text("title").notNull(),
    content: text("content").notNull().default(""),
    sortOrder: integer("sort_order").notNull(),
    isEnabled: boolean("is_enabled").notNull().default(true),
    includeInToc: boolean("include_in_toc").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("back_matter_items_order_unique").on(table.manuscriptId, table.sortOrder),
    index("back_matter_items_user_idx").on(table.userId),
    index("back_matter_items_project_idx").on(table.projectId),
  ],
);

export type FrontMatterItem = typeof frontMatterItems.$inferSelect;
export type NewFrontMatterItem = typeof frontMatterItems.$inferInsert;
export type BackMatterItem = typeof backMatterItems.$inferSelect;
export type NewBackMatterItem = typeof backMatterItems.$inferInsert;
