import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

/**
 * The author's own eyes-on check of a live listing — one row per
 * (project, marketplace).
 *
 * Each `*_verified` flag means "the author looked at the live page and
 * confirmed this matches what they published". Integers 0/1 rather than a
 * derived boolean, because the value is a recorded human act, ticked one
 * at a time. Nothing is scraped: a URL matching Amazon's shape proves
 * nothing about what the page shows, so no flag is ever set by the
 * system.
 */
export const listingVerifications = pgTable(
  "listing_verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    marketplace: text("marketplace").notNull().default("amazon.com"),
    listingUrl: text("listing_url"),
    asinOrIdentifier: text("asin_or_identifier"),
    titleVerified: integer("title_verified").notNull().default(0),
    subtitleVerified: integer("subtitle_verified").notNull().default(0),
    authorVerified: integer("author_verified").notNull().default(0),
    descriptionVerified: integer("description_verified").notNull().default(0),
    coverVerified: integer("cover_verified").notNull().default(0),
    priceVerified: integer("price_verified").notNull().default(0),
    formatVerified: integer("format_verified").notNull().default(0),
    categoriesVerified: integer("categories_verified").notNull().default(0),
    sampleVerified: integer("sample_verified").notNull().default(0),
    notes: text("notes"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("listing_verifications_project_marketplace_unique").on(
      table.projectId,
      table.marketplace,
    ),
    index("listing_verifications_user_idx").on(table.userId),
  ],
);

export type ListingVerification = typeof listingVerifications.$inferSelect;
export type NewListingVerification = typeof listingVerifications.$inferInsert;
