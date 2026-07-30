import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { manuscripts } from "./manuscripts";
import { projects } from "./projects";
import { users } from "./users";

/** One preferred-vs-avoid term pair. */
export type TermRule = { preferred: string; instead_of: string[]; note?: string };
/** A word or phrase whose capitalization the author has fixed. */
export type CapitalizationRule = { term: string; correct: string };
export type AcronymRule = { acronym: string; expansion: string; expand_on_first_use: boolean };

/**
 * The author's house style for one book.
 *
 * Two jobs. It feeds AI reviews, so a consistency pass knows that "e-book"
 * is wrong and "ebook" is right *for this book* rather than guessing. And
 * it drives deterministic consistency checks, which need no AI at all.
 *
 * JSON columns are validated by Zod on the way in — a rule array with the
 * wrong shape would silently break every later review.
 */
export const manuscriptStyleSheets = pgTable(
  "manuscript_style_sheets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    manuscriptId: uuid("manuscript_id")
      .notNull()
      .unique()
      .references(() => manuscripts.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    preferredTerms: jsonb("preferred_terms").$type<TermRule[]>(),
    prohibitedTerms: jsonb("prohibited_terms").$type<string[]>(),
    capitalizationRules: jsonb("capitalization_rules").$type<CapitalizationRule[]>(),
    hyphenationRules: jsonb("hyphenation_rules").$type<CapitalizationRule[]>(),
    acronymRules: jsonb("acronym_rules").$type<AcronymRule[]>(),
    /** "spell-out-under-ten" | "numerals" | "mixed". */
    numberStyle: text("number_style").notNull().default("spell-out-under-ten"),
    /** Mirrors writing_profiles.person, but for *checking* rather than writing. */
    pointOfView: text("point_of_view").notNull().default("second"),
    /** "use" | "avoid" | "no-preference". */
    contractionPreference: text("contraction_preference").notNull().default("use"),
    /** "title-case" | "sentence-case". */
    headingStyle: text("heading_style").notNull().default("title-case"),
    /** Free-text house rules, passed to AI reviews as delimited data. */
    customRules: text("custom_rules"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("manuscript_style_sheets_user_idx").on(table.userId),
    index("manuscript_style_sheets_project_idx").on(table.projectId),
  ],
);

export type ManuscriptStyleSheet = typeof manuscriptStyleSheets.$inferSelect;
export type NewManuscriptStyleSheet = typeof manuscriptStyleSheets.$inferInsert;
