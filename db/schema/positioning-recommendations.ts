import { index, jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import type { PositioningOutput } from "@/lib/ai/schemas/positioning";
import { aiGenerations } from "./ai-generations";
import { projects } from "./projects";
import { users } from "./users";

/**
 * AI positioning recommendations. Each generation appends a row; the author
 * accepts at most one, and regenerating simply produces another candidate —
 * accepted work is never overwritten.
 */
export const positioningRecommendations = pgTable(
  "positioning_recommendations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    generationId: uuid("generation_id").references(() => aiGenerations.id, {
      onDelete: "set null",
    }),
    /** The full structured recommendation, shaped by positioningOutputSchema. */
    content: jsonb("content").$type<PositioningOutput>().notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("positioning_recs_project_created_idx").on(table.projectId, table.createdAt),
    index("positioning_recs_user_id_idx").on(table.userId),
  ],
);

export type PositioningRecommendation = typeof positioningRecommendations.$inferSelect;
export type NewPositioningRecommendation = typeof positioningRecommendations.$inferInsert;
