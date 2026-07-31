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

export const keywordSetStatusEnum = pgEnum("keyword_set_status", [
  "draft",
  "reviewed",
  "selected",
  "archived",
]);

/** Where a candidate phrase came from — shown, because provenance changes trust. */
export const keywordSourceEnum = pgEnum("keyword_source", [
  "user",
  "ai",
  "reader-language",
  "book-positioning",
  "competitor-research",
  "manual-research",
]);

/** A named batch of keyword work for one format and marketplace. */
export const keywordSets = pgTable(
  "keyword_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    setName: text("set_name").notNull(),
    format: publishingFormatEnum("format").notNull().default("ebook"),
    marketplace: text("marketplace").notNull().default("amazon.com"),
    status: keywordSetStatusEnum("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("keyword_sets_project_idx").on(table.projectId),
    index("keyword_sets_user_idx").on(table.userId),
  ],
);

/**
 * One candidate phrase.
 *
 * The two scores are **guidance the product produced**, not marketplace
 * data — there is deliberately no "search volume" column, because the
 * product has no source for one and a fabricated number would be worse
 * than none. `prohibited_risk` is likewise a flag for the author to
 * consider, never a legal ruling.
 */
export const keywordCandidates = pgTable(
  "keyword_candidates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    keywordSetId: uuid("keyword_set_id")
      .notNull()
      .references(() => keywordSets.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    phrase: text("phrase").notNull(),
    /** e.g. problem-aware, outcome-focused. Free text, validated by Zod. */
    intent: text("intent"),
    source: keywordSourceEnum("source").notNull().default("user"),
    rationale: text("rationale"),
    /** 0-100, guidance only. */
    relevanceScore: integer("relevance_score"),
    specificityScore: integer("specificity_score"),
    competitionNotes: text("competition_notes"),
    /** Set when the phrase may be trademarked, misleading, or off-policy. */
    prohibitedRisk: text("prohibited_risk"),
    selected: integer("selected").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("keyword_candidates_set_idx").on(table.keywordSetId),
    index("keyword_candidates_project_idx").on(table.projectId),
    index("keyword_candidates_user_idx").on(table.userId),
  ],
);

export type KeywordSet = typeof keywordSets.$inferSelect;
export type KeywordCandidate = typeof keywordCandidates.$inferSelect;
export type NewKeywordCandidate = typeof keywordCandidates.$inferInsert;
