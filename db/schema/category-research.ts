import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { publishingFormatEnum } from "./publishing-profiles";
import { projects } from "./projects";
import { users } from "./users";

export const categoryResearchStatusEnum = pgEnum("category_research_status", [
  "idea",
  "researched",
  "shortlisted",
  "selected",
  "unavailable",
  "outdated",
]);

/**
 * One category the author researched — a *record of research*, never a
 * claim that the category currently exists.
 *
 * Category structures change under Amazon's control, which is why every
 * row carries `last_verified_at` and a source URL, has `outdated` and
 * `unavailable` as first-class statuses, and why the UI tells the author
 * to confirm the category inside KDP before submission. Nothing here is
 * scraped; every value was typed by the author.
 */
export const categoryResearchItems = pgTable(
  "category_research_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    marketplace: text("marketplace").notNull().default("amazon.com"),
    format: publishingFormatEnum("format").notNull().default("ebook"),
    /** e.g. "Business & Money > Small Business > Home-Based". */
    categoryPath: text("category_path").notNull(),
    categoryIdentifier: text("category_identifier"),
    sourceUrl: text("source_url"),
    rationale: text("rationale"),
    comparableTitles: text("comparable_titles"),
    fitNotes: text("fit_notes"),
    researchStatus: categoryResearchStatusEnum("research_status")
      .notNull()
      .default("idea"),
    selected: integer("selected").notNull().default(0),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("category_research_project_idx").on(table.projectId),
    index("category_research_user_idx").on(table.userId),
    index("category_research_status_idx").on(table.researchStatus),
  ],
);

export type CategoryResearchItem = typeof categoryResearchItems.$inferSelect;
export type NewCategoryResearchItem = typeof categoryResearchItems.$inferInsert;
