import {
  date,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

export const readerExperienceEnum = pgEnum("reader_experience_level", [
  "beginner",
  "some-experience",
  "intermediate",
  "advanced",
  "mixed",
]);

export const writingTimeEnum = pgEnum("preferred_writing_time", [
  "early-morning",
  "morning",
  "afternoon",
  "evening",
  "late-night",
  "flexible",
]);

/**
 * One planning record per project — the interactive form of the Ebook
 * Planning Workbook. Every column is nullable because the wizard saves
 * partial progress; required-field enforcement lives in the Zod schemas
 * (`lib/validations/planning.ts`) and the progress model.
 */
export const bookPlans = pgTable(
  "book_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    // Step 1 — Book Vision
    whyWriting: text("why_writing"),
    readerTransformation: text("reader_transformation"),
    primaryProblem: text("primary_problem"),
    desiredReaderAction: text("desired_reader_action"),
    personalConnection: text("personal_connection"),

    // Step 2 — Reader Avatar
    readerAgeRange: text("reader_age_range"),
    readerOccupation: text("reader_occupation"),
    readerExperienceLevel: readerExperienceEnum("reader_experience_level"),
    readerBiggestChallenge: text("reader_biggest_challenge"),
    readerDesiredOutcome: text("reader_desired_outcome"),
    // Dynamic list fields — validated as string arrays before persisting.
    readerCommonObjections: text("reader_common_objections").array(),
    readerFears: text("reader_fears").array(),
    readerMotivations: text("reader_motivations").array(),

    // Step 3 — Book Positioning
    uniqueAngle: text("unique_angle"),
    competingBooks: text("competing_books"),
    bookDifference: text("book_difference"),
    coreBookPromise: text("core_book_promise"),
    credibilityReason: text("credibility_reason"),

    // Step 4 — Writing Plan
    targetWordCount: integer("target_word_count"),
    dailyWordGoal: integer("daily_word_goal"),
    weeklyWritingDays: integer("weekly_writing_days"),
    plannedStartDate: date("planned_start_date"),
    targetCompletionDate: date("target_completion_date"),
    preferredWritingTime: writingTimeEnum("preferred_writing_time"),

    planningCompletedAt: timestamp("planning_completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("book_plans_project_id_unique").on(table.projectId)],
);

export type BookPlan = typeof bookPlans.$inferSelect;
export type NewBookPlan = typeof bookPlans.$inferInsert;
