import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type DbExecutor } from "@/lib/db";
import {
  chapterBriefs,
  chapterSections,
  chapterSourceLinks,
  chapterVersions,
  exportJobs,
  manuscriptChapters,
  manuscriptFindings,
  manuscripts,
  projectSources,
  writingProfiles,
  type ChapterBrief,
  type ChapterSection,
  type ChapterVersion,
  type Manuscript,
  type ManuscriptChapter,
  type ProjectSource,
  type WritingProfile,
} from "@/db/schema";

/**
 * Ownership-scoped reads for the manuscript tables.
 *
 * Every function here takes a `userId` and puts it in the WHERE clause —
 * the same IDOR defence used by lib/db/projects.ts and lib/db/ai.ts. A
 * chapter belonging to someone else is indistinguishable from one that
 * does not exist: callers get `null` either way and render a plain
 * not-found, so the API never reveals whether a record exists.
 *
 * Note in particular that chapters are addressed by their own id, *not*
 * by "the chapter at index N of project P". A caller therefore cannot
 * reach another author's chapter by guessing an index — and cannot reach
 * it by guessing an id either, because the id alone is not sufficient:
 * the query also demands the row's user_id match the session.
 */

export type ChapterWithContext = {
  chapter: ManuscriptChapter;
  brief: ChapterBrief | null;
  sections: ChapterSection[];
};

/** The project's writing workspace, or null before it is initialized. */
export async function findManuscript(
  projectId: string,
  userId: string,
  executor?: DbExecutor,
): Promise<Manuscript | null> {
  const db = executor ?? getDb();
  const [row] = await db
    .select()
    .from(manuscripts)
    .where(and(eq(manuscripts.projectId, projectId), eq(manuscripts.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** All chapters of a project's manuscript, in reading order. */
export async function listManuscriptChapters(
  projectId: string,
  userId: string,
  executor?: DbExecutor,
): Promise<ManuscriptChapter[]> {
  const db = executor ?? getDb();
  return db
    .select()
    .from(manuscriptChapters)
    .where(
      and(eq(manuscriptChapters.projectId, projectId), eq(manuscriptChapters.userId, userId)),
    )
    .orderBy(asc(manuscriptChapters.sortOrder));
}

/**
 * Chapter list for the dashboard — deliberately excludes `content`.
 *
 * A manuscript is megabytes of prose; the dashboard needs titles, counts,
 * and statuses. Selecting the body for a list view would move the whole
 * book across the wire on every page load, and would put private chapter
 * text into places that have no business holding it.
 */
export async function listChapterSummaries(projectId: string, userId: string) {
  const db = getDb();
  return db
    .select({
      id: manuscriptChapters.id,
      chapterNumber: manuscriptChapters.chapterNumber,
      sortOrder: manuscriptChapters.sortOrder,
      title: manuscriptChapters.title,
      wordCount: manuscriptChapters.wordCount,
      targetWordCount: manuscriptChapters.targetWordCount,
      status: manuscriptChapters.status,
      currentVersion: manuscriptChapters.currentVersion,
      approvedAt: manuscriptChapters.approvedAt,
      lastGeneratedAt: manuscriptChapters.lastGeneratedAt,
      updatedAt: manuscriptChapters.updatedAt,
    })
    .from(manuscriptChapters)
    .where(
      and(eq(manuscriptChapters.projectId, projectId), eq(manuscriptChapters.userId, userId)),
    )
    .orderBy(asc(manuscriptChapters.sortOrder));
}

export type ChapterSummary = Awaited<ReturnType<typeof listChapterSummaries>>[number];

/** One chapter, scoped to its owner. */
export async function findOwnedChapter(
  chapterId: string,
  userId: string,
  executor?: DbExecutor,
): Promise<ManuscriptChapter | null> {
  const db = executor ?? getDb();
  const [row] = await db
    .select()
    .from(manuscriptChapters)
    .where(and(eq(manuscriptChapters.id, chapterId), eq(manuscriptChapters.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** A chapter with its brief and sections, scoped to its owner. */
export async function findChapterWithContext(
  chapterId: string,
  userId: string,
): Promise<ChapterWithContext | null> {
  const chapter = await findOwnedChapter(chapterId, userId);
  if (!chapter) return null;

  const db = getDb();
  const [brief] = await db
    .select()
    .from(chapterBriefs)
    .where(and(eq(chapterBriefs.chapterId, chapterId), eq(chapterBriefs.userId, userId)))
    .limit(1);

  const sections = await db
    .select()
    .from(chapterSections)
    .where(and(eq(chapterSections.chapterId, chapterId), eq(chapterSections.userId, userId)))
    .orderBy(asc(chapterSections.sortOrder));

  return { chapter, brief: brief ?? null, sections };
}

/** Sections of one chapter, in order. */
export async function listChapterSections(
  chapterId: string,
  userId: string,
  executor?: DbExecutor,
): Promise<ChapterSection[]> {
  const db = executor ?? getDb();
  return db
    .select()
    .from(chapterSections)
    .where(and(eq(chapterSections.chapterId, chapterId), eq(chapterSections.userId, userId)))
    .orderBy(asc(chapterSections.sortOrder));
}

/** One section, scoped to its owner. */
export async function findOwnedSection(
  sectionId: string,
  userId: string,
  executor?: DbExecutor,
): Promise<ChapterSection | null> {
  const db = executor ?? getDb();
  const [row] = await db
    .select()
    .from(chapterSections)
    .where(and(eq(chapterSections.id, sectionId), eq(chapterSections.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Version metadata for the history list — no chapter text. */
export async function listChapterVersionSummaries(chapterId: string, userId: string) {
  const db = getDb();
  return db
    .select({
      id: chapterVersions.id,
      version: chapterVersions.version,
      source: chapterVersions.source,
      restoredFromVersion: chapterVersions.restoredFromVersion,
      title: chapterVersions.title,
      wordCount: chapterVersions.wordCount,
      createdAt: chapterVersions.createdAt,
    })
    .from(chapterVersions)
    .where(and(eq(chapterVersions.chapterId, chapterId), eq(chapterVersions.userId, userId)))
    .orderBy(desc(chapterVersions.version));
}

export type ChapterVersionSummary = Awaited<
  ReturnType<typeof listChapterVersionSummaries>
>[number];

/** One stored version, with its text, scoped to its owner. */
export async function findChapterVersion(
  chapterId: string,
  userId: string,
  version: number,
  executor?: DbExecutor,
): Promise<ChapterVersion | null> {
  const db = executor ?? getDb();
  const [row] = await db
    .select()
    .from(chapterVersions)
    .where(
      and(
        eq(chapterVersions.chapterId, chapterId),
        eq(chapterVersions.userId, userId),
        eq(chapterVersions.version, version),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** The project's writing profile, or null if the author has not set one. */
export async function findWritingProfile(
  projectId: string,
  userId: string,
  executor?: DbExecutor,
): Promise<WritingProfile | null> {
  const db = executor ?? getDb();
  const [row] = await db
    .select()
    .from(writingProfiles)
    .where(and(eq(writingProfiles.projectId, projectId), eq(writingProfiles.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Every source in the project's library, newest first. */
export async function listProjectSources(
  projectId: string,
  userId: string,
): Promise<ProjectSource[]> {
  const db = getDb();
  return db
    .select()
    .from(projectSources)
    .where(and(eq(projectSources.projectId, projectId), eq(projectSources.userId, userId)))
    .orderBy(desc(projectSources.createdAt));
}

/** One source, scoped to its owner. */
export async function findOwnedSource(
  sourceId: string,
  userId: string,
): Promise<ProjectSource | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(projectSources)
    .where(and(eq(projectSources.id, sourceId), eq(projectSources.userId, userId)))
    .limit(1);
  return row ?? null;
}

export type LinkedSource = { link: { id: string; note: string | null }; source: ProjectSource };

/**
 * The sources a chapter is written from.
 *
 * The join carries the owner on *both* sides. That is not redundant: it is
 * what guarantees a prompt can never be handed material from another
 * project or another author, even if a link row were somehow written with
 * a mismatched source.
 */
export async function listChapterSources(
  chapterId: string,
  userId: string,
  executor?: DbExecutor,
): Promise<LinkedSource[]> {
  const db = executor ?? getDb();
  const rows = await db
    .select({
      linkId: chapterSourceLinks.id,
      note: chapterSourceLinks.note,
      source: projectSources,
    })
    .from(chapterSourceLinks)
    .innerJoin(
      projectSources,
      and(
        eq(chapterSourceLinks.sourceId, projectSources.id),
        eq(projectSources.userId, userId),
        eq(chapterSourceLinks.projectId, projectSources.projectId),
      ),
    )
    .where(
      and(eq(chapterSourceLinks.chapterId, chapterId), eq(chapterSourceLinks.userId, userId)),
    )
    .orderBy(asc(projectSources.createdAt));

  return rows.map((row) => ({
    link: { id: row.linkId, note: row.note },
    source: row.source,
  }));
}

/** Which of the given sources are linked to a chapter — for the picker UI. */
export async function listChapterSourceIds(
  chapterId: string,
  userId: string,
): Promise<Set<string>> {
  const db = getDb();
  const rows = await db
    .select({ sourceId: chapterSourceLinks.sourceId })
    .from(chapterSourceLinks)
    .where(
      and(eq(chapterSourceLinks.chapterId, chapterId), eq(chapterSourceLinks.userId, userId)),
    );
  return new Set(rows.map((row) => row.sourceId));
}

/** How many chapters link each source — shown in the source library. */
export async function countSourceUsage(
  sourceIds: string[],
  userId: string,
): Promise<Map<string, number>> {
  if (sourceIds.length === 0) return new Map();
  const db = getDb();
  const rows = await db
    .select({ sourceId: chapterSourceLinks.sourceId })
    .from(chapterSourceLinks)
    .where(
      and(
        inArray(chapterSourceLinks.sourceId, sourceIds),
        eq(chapterSourceLinks.userId, userId),
      ),
    );
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.sourceId, (counts.get(row.sourceId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Word and chapter totals across every book the caller owns.
 *
 * Reads the stored counts rather than the chapter bodies: the dashboard
 * needs three numbers, not megabytes of manuscript, and prose has no
 * business being loaded for a summary card.
 */
export async function getWritingTotals(
  userId: string,
): Promise<{ words: number; chapters: number; approved: number }> {
  const db = getDb();
  const [row] = await db
    .select({
      words: sql<number>`coalesce(sum(${manuscriptChapters.wordCount}), 0)`.mapWith(Number),
      chapters: sql<number>`count(*)`.mapWith(Number),
      approved:
        sql<number>`count(*) filter (where ${manuscriptChapters.status} = 'approved')`.mapWith(
          Number,
        ),
    })
    .from(manuscriptChapters)
    .where(eq(manuscriptChapters.userId, userId));

  return row ?? { words: 0, chapters: 0, approved: 0 };
}

/**
 * Editing and export totals across every book this user owns.
 *
 * Counted from stored rows, like every other figure the dashboard shows.
 * Deleted export files still count as exports — the author did export;
 * they simply cleaned up afterwards.
 */
export async function getEditingTotals(
  userId: string,
): Promise<{ openFindings: number; blockingFindings: number; exports: number }> {
  const db = getDb();

  const [findings] = await db
    .select({
      open: sql<number>`count(*) filter (where ${manuscriptFindings.status} = 'open')`.mapWith(
        Number,
      ),
      blocking:
        sql<number>`count(*) filter (where ${manuscriptFindings.status} = 'open' and ${manuscriptFindings.severity} = 'blocking')`.mapWith(
          Number,
        ),
    })
    .from(manuscriptFindings)
    .where(eq(manuscriptFindings.userId, userId));

  const [exported] = await db
    .select({
      completed:
        sql<number>`count(*) filter (where ${exportJobs.status} = 'completed' or ${exportJobs.fileDeleted})`.mapWith(
          Number,
        ),
    })
    .from(exportJobs)
    .where(eq(exportJobs.userId, userId));

  return {
    openFindings: findings?.open ?? 0,
    blockingFindings: findings?.blocking ?? 0,
    exports: exported?.completed ?? 0,
  };
}
