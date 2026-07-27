import "server-only";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { getDb, type DbExecutor } from "@/lib/db";
import {
  aiGenerations,
  outlineChapters,
  outlines,
  positioningRecommendations,
  titleOptions,
  type AiGeneration,
  type Outline,
  type OutlineChapter,
  type PositioningRecommendation,
  type TitleOption,
} from "@/db/schema";

/**
 * Ownership-scoped reads for the AI feature tables. Every query carries the
 * owner's user_id in its WHERE clause — the same IDOR defence as
 * lib/db/projects.ts. None of these helpers trust a client-supplied user.
 */

export type OutlineWithChapters = {
  outline: Outline;
  chapters: OutlineChapter[];
};

/** All positioning recommendations for a project, newest first. */
export async function listPositioningRecommendations(
  projectId: string,
  userId: string,
): Promise<PositioningRecommendation[]> {
  const db = getDb();
  return db
    .select()
    .from(positioningRecommendations)
    .where(
      and(
        eq(positioningRecommendations.projectId, projectId),
        eq(positioningRecommendations.userId, userId),
      ),
    )
    .orderBy(desc(positioningRecommendations.createdAt));
}

/** The accepted recommendation, if the author has accepted one. */
export async function findAcceptedPositioning(
  projectId: string,
  userId: string,
): Promise<PositioningRecommendation | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(positioningRecommendations)
    .where(
      and(
        eq(positioningRecommendations.projectId, projectId),
        eq(positioningRecommendations.userId, userId),
        isNotNull(positioningRecommendations.acceptedAt),
      ),
    )
    .orderBy(desc(positioningRecommendations.acceptedAt))
    .limit(1);
  return row ?? null;
}

/** All generated title options for a project, newest run first, in run order. */
export async function listTitleOptions(
  projectId: string,
  userId: string,
): Promise<TitleOption[]> {
  const db = getDb();
  return db
    .select()
    .from(titleOptions)
    .where(and(eq(titleOptions.projectId, projectId), eq(titleOptions.userId, userId)))
    .orderBy(desc(titleOptions.createdAt), asc(titleOptions.sortOrder));
}

/**
 * The current outline version with its chapters, or null before one exists.
 *
 * Accepts an executor so a caller holding a transaction (the outline save
 * path, which locks the project row first) reads the same snapshot it is
 * about to write against.
 */
export async function findCurrentOutline(
  projectId: string,
  userId: string,
  executor?: DbExecutor,
): Promise<OutlineWithChapters | null> {
  const db = executor ?? getDb();
  const [outline] = await db
    .select()
    .from(outlines)
    .where(
      and(
        eq(outlines.projectId, projectId),
        eq(outlines.userId, userId),
        eq(outlines.isCurrent, true),
      ),
    )
    .limit(1);
  if (!outline) return null;

  const chapters = await db
    .select()
    .from(outlineChapters)
    .where(and(eq(outlineChapters.outlineId, outline.id), eq(outlineChapters.userId, userId)))
    .orderBy(asc(outlineChapters.sortOrder));

  return { outline, chapters };
}

/**
 * A specific outline version with chapters, scoped to the owner. Accepts an
 * executor so a restore can read and write inside one transaction.
 */
export async function findOutlineVersion(
  projectId: string,
  userId: string,
  version: number,
  executor?: DbExecutor,
): Promise<OutlineWithChapters | null> {
  const db = executor ?? getDb();
  const [outline] = await db
    .select()
    .from(outlines)
    .where(
      and(
        eq(outlines.projectId, projectId),
        eq(outlines.userId, userId),
        eq(outlines.version, version),
      ),
    )
    .limit(1);
  if (!outline) return null;

  const chapters = await db
    .select()
    .from(outlineChapters)
    .where(and(eq(outlineChapters.outlineId, outline.id), eq(outlineChapters.userId, userId)))
    .orderBy(asc(outlineChapters.sortOrder));

  return { outline, chapters };
}

/** Version metadata for the history list — no chapter content. */
export async function listOutlineVersions(projectId: string, userId: string) {
  const db = getDb();
  return db
    .select({
      id: outlines.id,
      version: outlines.version,
      source: outlines.source,
      restoredFromVersion: outlines.restoredFromVersion,
      isCurrent: outlines.isCurrent,
      createdAt: outlines.createdAt,
    })
    .from(outlines)
    .where(and(eq(outlines.projectId, projectId), eq(outlines.userId, userId)))
    .orderBy(desc(outlines.version));
}

/** Generation history for one project, newest first. */
export async function listProjectGenerations(
  projectId: string,
  userId: string,
  limit = 50,
): Promise<AiGeneration[]> {
  const db = getDb();
  return db
    .select()
    .from(aiGenerations)
    .where(and(eq(aiGenerations.projectId, projectId), eq(aiGenerations.userId, userId)))
    .orderBy(desc(aiGenerations.createdAt))
    .limit(limit);
}

/** Generation history across all of a user's projects, newest first. */
export async function listUserGenerations(
  userId: string,
  limit = 100,
): Promise<AiGeneration[]> {
  const db = getDb();
  return db
    .select()
    .from(aiGenerations)
    .where(eq(aiGenerations.userId, userId))
    .orderBy(desc(aiGenerations.createdAt))
    .limit(limit);
}
