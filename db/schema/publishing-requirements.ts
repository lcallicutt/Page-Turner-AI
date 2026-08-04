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

export const requirementVerificationEnum = pgEnum("requirement_verification_status", [
  "verified",
  "needs_review",
  "outdated",
  "unknown",
]);

/**
 * A reference to a retailer requirement — the system that stops unstable
 * Amazon rules being hardcoded as permanent product truth.
 *
 * Every place the product mentions a KDP rule, format, or limit reads a
 * row from this table and shows the official source URL and the last
 * verified date beside it. When a rule changes, the row is updated or
 * archived and a new version added — the copy in the UI never has to be
 * hunted down, because the copy *is* this data.
 *
 * Global rather than user-owned: requirements are facts about a
 * retailer, not about a project. Seeded from
 * `lib/publishing/requirements/requirement-seeds.ts`, and only with
 * broadly stable structural facts; unstable numeric values are stored
 * only with their source and verification date.
 */
export const publishingRequirementReferences = pgTable(
  "publishing_requirement_references",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requirementKey: text("requirement_key").notNull(),
    title: text("title").notNull(),
    /** e.g. metadata, files, pricing, isbn, categories, account. */
    category: text("category").notNull(),
    marketplace: text("marketplace").notNull().default("amazon.com"),
    format: text("format").notNull().default("all"),
    summary: text("summary").notNull(),
    officialSourceUrl: text("official_source_url").notNull(),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
    verificationStatus: requirementVerificationEnum("verification_status")
      .notNull()
      .default("needs_review"),
    version: integer("version").notNull().default(1),
    isActive: boolean("is_active").notNull().default(true),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("publishing_requirements_key_version_unique").on(
      table.requirementKey,
      table.version,
    ),
    index("publishing_requirements_category_idx").on(table.category),
  ],
);

export type PublishingRequirementReference =
  typeof publishingRequirementReferences.$inferSelect;
export type NewPublishingRequirementReference =
  typeof publishingRequirementReferences.$inferInsert;
