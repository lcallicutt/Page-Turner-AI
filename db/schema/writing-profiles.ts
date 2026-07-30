import { boolean, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

/** Narrative person the book is written in. */
export const writingPersonEnum = pgEnum("writing_person", ["first", "second", "third"]);

/** How formal the prose should read. */
export const writingFormalityEnum = pgEnum("writing_formality", [
  "conversational",
  "balanced",
  "professional",
  "academic",
]);

/** How much of a device (humour, story, data) the author wants. */
export const writingIntensityEnum = pgEnum("writing_intensity", [
  "none",
  "light",
  "moderate",
  "heavy",
]);

/** Reading level the prose targets. */
export const readingLevelEnum = pgEnum("reading_level", [
  "general",
  "beginner",
  "intermediate",
  "advanced",
]);

/**
 * The author's writing preferences for one project — the voice every
 * chapter generation is asked to write in.
 *
 * One row per project. Deliberately a set of bounded, enumerated choices
 * plus two short free-text notes: the prompt layer turns these into
 * instructions we control, so the author steers the voice without being
 * able to inject arbitrary instructions into the system prompt.
 *
 * Note what is absent: there is no "write exactly like <author>" field.
 * Imitating a specific living writer is out of scope by design, so the
 * schema offers no place to ask for it.
 */
export const writingProfiles = pgTable("writing_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  person: writingPersonEnum("person").notNull().default("second"),
  formality: writingFormalityEnum("formality").notNull().default("conversational"),
  humor: writingIntensityEnum("humor").notNull().default("light"),
  storytelling: writingIntensityEnum("storytelling").notNull().default("moderate"),
  dataUse: writingIntensityEnum("data_use").notNull().default("light"),
  readingLevel: readingLevelEnum("reading_level").notNull().default("general"),
  /** Prefer concrete worked examples over abstract explanation. */
  useExamples: boolean("use_examples").notNull().default(true),
  useAnalogies: boolean("use_analogies").notNull().default(true),
  /** Include short reflection/action prompts at section ends. */
  useActionPrompts: boolean("use_action_prompts").notNull().default(true),
  /** Default word target for a generated chapter, when the brief has none. */
  defaultChapterWordTarget: integer("default_chapter_word_target").notNull().default(2000),
  /** Free-text voice notes from the author (sanitized into a data block). */
  styleNotes: text("style_notes"),
  /** Words, phrasings, or topics the author never wants to see. */
  avoidNotes: text("avoid_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type WritingProfile = typeof writingProfiles.$inferSelect;
export type NewWritingProfile = typeof writingProfiles.$inferInsert;
