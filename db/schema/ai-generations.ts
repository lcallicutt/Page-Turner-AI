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
import { sql } from "drizzle-orm";
import { projects } from "./projects";
import { users } from "./users";

export const generationKindEnum = pgEnum("generation_kind", [
  "positioning",
  "titles",
  "outline",
  "outline-chapter",
]);

export const generationStatusEnum = pgEnum("generation_status", [
  "pending",
  "succeeded",
  "failed",
]);

/**
 * One row per AI generation request — the audit trail behind the history
 * page and the usage meter.
 *
 * Deliberately metadata-only: prompts and outputs are NOT stored here.
 * Results live in their feature tables (positioning_recommendations,
 * title_options, outlines); keeping private book content out of the audit
 * log means reading history never exposes manuscript material.
 */
export const aiGenerations = pgTable(
  "ai_generations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: generationKindEnum("kind").notNull(),
    status: generationStatusEnum("status").notNull().default("pending"),
    /** Version of the prompt template used, e.g. "positioning-v1". */
    promptVersion: text("prompt_version").notNull(),
    /** Provider name ("anthropic" | "mock"). */
    provider: text("provider"),
    /** Model identifier reported by the provider. */
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    /** Our internal error code when status = failed. Never a raw provider message. */
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("ai_generations_user_created_idx").on(table.userId, table.createdAt),
    index("ai_generations_project_created_idx").on(table.projectId, table.createdAt),
    // Duplicate-submission guard: at most one in-flight generation of a
    // given kind per project. Enforced by the database, not just the UI.
    uniqueIndex("ai_generations_pending_unique")
      .on(table.projectId, table.kind)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export type AiGeneration = typeof aiGenerations.$inferSelect;
export type NewAiGeneration = typeof aiGenerations.$inferInsert;
