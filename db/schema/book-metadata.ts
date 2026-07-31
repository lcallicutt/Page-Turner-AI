import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

/**
 * One contributor as entered by the author. Roles are validated by Zod on
 * the way in; names are never invented or filled in from the account.
 */
export type Contributor = {
  role:
    | "author"
    | "editor"
    | "illustrator"
    | "translator"
    | "foreword"
    | "photographer"
    | "other";
  name: string;
};

/**
 * The book's retailer-facing metadata — one row per project.
 *
 * Deliberately separate from the manuscript: the title an author sells
 * under is a decision that may differ from the working title, and the
 * workspace warns about the difference rather than silently syncing
 * either direction.
 *
 * The AI-disclosure field is *notes about the author's decision*, not a
 * legal determination. Whether and how AI-assisted content must be
 * disclosed is the retailer's current policy, referenced with a
 * verification date — never asserted here as settled truth.
 */
export const bookMetadata = pgTable(
  "book_metadata",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    language: text("language").notNull().default("English"),
    bookTitle: text("book_title"),
    subtitle: text("subtitle"),
    seriesName: text("series_name"),
    seriesNumber: integer("series_number"),
    editionNumber: integer("edition_number"),
    authorName: text("author_name"),
    contributors: jsonb("contributors").$type<Contributor[]>(),
    publisherName: text("publisher_name"),
    imprintName: text("imprint_name"),
    publicationDate: timestamp("publication_date", { withTimezone: true }),
    primaryAudience: text("primary_audience"),
    minimumReaderAge: integer("minimum_reader_age"),
    maximumReaderAge: integer("maximum_reader_age"),
    adultContentFlag: boolean("adult_content_flag").notNull().default(false),
    publicDomainFlag: boolean("public_domain_flag").notNull().default(false),
    aiContentDisclosureNotes: text("ai_content_disclosure_notes"),
    metadataNotes: text("metadata_notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("book_metadata_project_unique").on(table.projectId),
    index("book_metadata_user_idx").on(table.userId),
  ],
);

export type BookMetadata = typeof bookMetadata.$inferSelect;
export type NewBookMetadata = typeof bookMetadata.$inferInsert;
