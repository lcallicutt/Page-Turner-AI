import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { manuscriptChapters, outlineChapters, type OutlineChapter } from "@/db/schema";
import {
  findChapterWithContext,
  findOwnedSection,
  findWritingProfile,
  listChapterSources,
  listChapterSections,
  listManuscriptChapters,
} from "@/lib/db/manuscript";
import { findOwnedProjectWithPlan } from "@/lib/db/projects";
import {
  plainTextToRichText,
  richTextToPlainText,
  sanitizeRichText,
} from "@/lib/manuscript/rich-text";
import {
  recordManuscriptActivity,
  syncManuscriptStatus,
  writeChapterContent,
  writeSectionContent,
} from "@/lib/manuscript/service";
import type { ChapterPart, EditAction } from "@/lib/validations/manuscript";
import { AiError } from "./errors";
import { runStructuredGeneration } from "./generation-service";
import {
  buildChapterDraftPrompt,
  buildChapterPartPrompt,
  buildChapterSectionPrompt,
  buildChapterSummaryPrompt,
  buildSelectionEditPrompt,
  CHAPTER_DRAFT_PROMPT_VERSION,
  CHAPTER_PART_PROMPT_VERSION,
  CHAPTER_SECTION_PROMPT_VERSION,
  CHAPTER_SUMMARY_PROMPT_VERSION,
  SELECTION_EDIT_PROMPT_VERSION,
  type ChapterPromptContext,
} from "./prompts/chapter";
import {
  chapterDraftOutputSchema,
  chapterPartOutputSchema,
  chapterSectionOutputSchema,
  chapterSummaryOutputSchema,
  editSuggestionOutputSchema,
} from "./schemas/chapter";
import type { GenerationKind } from "./types";

/**
 * Chapter-writing AI flows.
 *
 * Each one follows the same shape as the Phase 3 features: load owned data
 * (the IDOR guard), build a versioned prompt from it, run it through the
 * shared gateway for usage limits and the duplicate lock, then persist.
 *
 * Two Phase 4 specifics:
 *
 * - Generations are keyed on the chapter they target, so two chapters can
 *   draft at once but the same chapter cannot be drafted twice.
 * - Model output is prose, not markup. It is converted to the stored
 *   subset and sanitized on the way in, exactly like text typed into the
 *   browser — a model is not a trusted source.
 */

/** Assemble everything a chapter prompt needs, all of it ownership-scoped. */
async function loadChapterContext(
  chapterId: string,
  userId: string,
  instructions: string | null,
): Promise<ChapterPromptContext> {
  const loaded = await findChapterWithContext(chapterId, userId);
  if (!loaded) throw new AiError("provider", "Chapter not found");

  const project = await findOwnedProjectWithPlan(loaded.chapter.projectId, userId);
  if (!project) throw new AiError("provider", "Project not found");

  const profile = await findWritingProfile(loaded.chapter.projectId, userId);
  const sources = await listChapterSources(chapterId, userId);

  // Neighbours as titles and summaries only — never their bodies.
  const siblings = await listManuscriptChapters(loaded.chapter.projectId, userId);
  const index = siblings.findIndex((c) => c.id === chapterId);
  const toNeighbour = (chapter: (typeof siblings)[number] | undefined) =>
    chapter
      ? {
          chapterNumber: chapter.chapterNumber,
          title: chapter.title,
          summary: chapter.summary,
        }
      : null;

  let outlineChapter: OutlineChapter | null = null;
  if (loaded.chapter.outlineChapterId) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(outlineChapters)
      .where(
        and(
          eq(outlineChapters.id, loaded.chapter.outlineChapterId),
          eq(outlineChapters.userId, userId),
        ),
      )
      .limit(1);
    outlineChapter = row ?? null;
  }

  return {
    project: project.project,
    plan: project.plan,
    profile,
    chapter: loaded.chapter,
    brief: loaded.brief,
    outlineChapter,
    sources,
    previous: toNeighbour(index > 0 ? siblings[index - 1] : undefined),
    next: toNeighbour(index >= 0 ? siblings[index + 1] : undefined),
    instructions,
  };
}

// ---------------------------------------------------------------------------
// Full chapter draft
// ---------------------------------------------------------------------------

export interface ChapterDraftResult {
  version: number;
  wordCount: number;
  generationId: string;
  /** Material only the author can supply, surfaced instead of invented. */
  gapsToFill: string[];
}

/**
 * Draft a whole chapter.
 *
 * The draft replaces the chapter body, which is why `expectedVersion` is
 * threaded through from the caller: a generation started before the author
 * made an edit must not silently discard that edit. The version is
 * re-checked inside the write, after the model call, so the several
 * seconds a generation takes is not a window in which work can be lost.
 */
export async function generateChapterDraft(
  chapterId: string,
  userId: string,
  options: { instructions?: string | null; expectedVersion?: number | null } = {},
): Promise<ChapterDraftResult> {
  const context = await loadChapterContext(chapterId, userId, options.instructions ?? null);
  const prompt = buildChapterDraftPrompt(context);

  const result = await runStructuredGeneration({
    userId,
    projectId: context.chapter.projectId,
    kind: "chapter-draft-generation",
    targetId: chapterId,
    promptVersion: CHAPTER_DRAFT_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: chapterDraftOutputSchema,
    // A chapter is long; the default cap is sized for outlines.
    maxTokens: 16000,
    persist: async (output, generationId) => {
      const content = sanitizeRichText(plainTextToRichText(output.body));
      if (!content) {
        throw new AiError("invalid-output", "The chapter came back empty", { retryable: true });
      }

      const outcome = await writeChapterContent({
        chapterId,
        userId,
        expectedVersion: options.expectedVersion ?? null,
        title: output.title || context.chapter.title,
        content,
        source: "generated",
        generationId,
        status: "drafted",
      });

      // Throwing here is deliberate: the gateway refunds the usage slot and
      // records the failure, rather than charging the author for a draft
      // that was discarded because their chapter had moved on.
      if (outcome.kind === "stale") {
        throw new AiError(
          "provider",
          "The chapter changed while it was being written — reload and try again",
        );
      }
      if (outcome.kind === "approved") {
        throw new AiError("provider", "This chapter is approved. Reopen it before generating.");
      }
      if (outcome.kind === "not-found") {
        throw new AiError("provider", "Chapter not found");
      }
      return outcome;
    },
  });

  await persistChapterSummary(chapterId, userId, result.output.summary);
  await syncManuscriptStatus(context.chapter.projectId, userId);
  await recordManuscriptActivity(
    context.chapter.projectId,
    userId,
    "chapter_generated",
    `Drafted chapter ${context.chapter.chapterNumber}: ${context.chapter.title}`,
    { chapter: context.chapter.chapterNumber, words: result.persisted.wordCount },
  );

  return {
    version: result.persisted.version,
    wordCount: result.persisted.wordCount,
    generationId: result.generationId,
    gapsToFill: result.output.gapsToFill,
  };
}

/** Store the model's recap on the chapter. Never fails the whole request. */
async function persistChapterSummary(
  chapterId: string,
  userId: string,
  summary: string,
): Promise<void> {
  if (!summary.trim()) return;
  const db = getDb();
  await db
    .update(manuscriptChapters)
    .set({ summary: summary.trim().slice(0, 3000), updatedAt: new Date() })
    .where(
      and(eq(manuscriptChapters.id, chapterId), eq(manuscriptChapters.userId, userId)),
    );
}

// ---------------------------------------------------------------------------
// One section
// ---------------------------------------------------------------------------

export interface SectionDraftResult {
  sectionId: string;
  wordCount: number;
  generationId: string;
}

/**
 * Draft a single section.
 *
 * Section text lands on the section row, not the chapter body. Composing
 * is a separate, explicit step, so generating a section never silently
 * rewrites prose the author has already assembled and edited.
 */
export async function generateChapterSection(
  sectionId: string,
  userId: string,
  instructions: string | null = null,
): Promise<SectionDraftResult> {
  const section = await findOwnedSection(sectionId, userId);
  if (!section) throw new AiError("provider", "Section not found");

  const context = await loadChapterContext(section.chapterId, userId, instructions);
  const siblings = await listChapterSections(section.chapterId, userId);
  const prompt = buildChapterSectionPrompt({ ...context, section, siblings });

  const result = await runStructuredGeneration({
    userId,
    projectId: section.projectId,
    kind: "chapter-section-generation",
    targetId: sectionId,
    promptVersion: CHAPTER_SECTION_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: chapterSectionOutputSchema,
    maxTokens: 8000,
    persist: async (output, generationId) => {
      const content = sanitizeRichText(plainTextToRichText(output.body));
      if (!content) {
        throw new AiError("invalid-output", "The section came back empty", { retryable: true });
      }
      const written = await writeSectionContent({
        sectionId,
        userId,
        title: output.title || section.title,
        content,
        generationId,
      });
      if (!written) throw new AiError("provider", "Section not found");
      return written;
    },
  });

  await recordManuscriptActivity(
    section.projectId,
    userId,
    "chapter_section_generated",
    `Drafted a section of chapter ${context.chapter.chapterNumber}`,
    { chapter: context.chapter.chapterNumber, words: result.persisted.wordCount },
  );

  return {
    sectionId,
    wordCount: result.persisted.wordCount,
    generationId: result.generationId,
  };
}

// ---------------------------------------------------------------------------
// Introduction / conclusion / transition
// ---------------------------------------------------------------------------

const PART_KINDS: Record<ChapterPart, GenerationKind> = {
  introduction: "chapter-introduction-generation",
  conclusion: "chapter-conclusion-generation",
  transition: "chapter-transition-generation",
};

export interface ChapterPartResult {
  /** The proposed passage, as stored-subset rich text. */
  proposal: string;
  generationId: string;
}

/**
 * Generate a chapter's opening, closing, or a bridge into the next chapter.
 *
 * Returned as a proposal and *not* written to the chapter. These pieces
 * are meant to be dropped into a specific spot the author chooses; writing
 * them automatically would either overwrite the chapter or guess at where
 * they belong. Acceptance goes through the ordinary chapter save.
 */
export async function generateChapterPart(
  chapterId: string,
  userId: string,
  part: ChapterPart,
  instructions: string | null = null,
): Promise<ChapterPartResult> {
  const context = await loadChapterContext(chapterId, userId, instructions);
  const prompt = buildChapterPartPrompt(context, part);

  const result = await runStructuredGeneration({
    userId,
    projectId: context.chapter.projectId,
    kind: PART_KINDS[part],
    targetId: chapterId,
    promptVersion: CHAPTER_PART_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: chapterPartOutputSchema,
    maxTokens: 4000,
    persist: async (output) => {
      const proposal = sanitizeRichText(plainTextToRichText(output.body));
      if (!proposal) {
        throw new AiError("invalid-output", "That came back empty", { retryable: true });
      }
      return { proposal };
    },
  });

  return { proposal: result.persisted.proposal, generationId: result.generationId };
}

// ---------------------------------------------------------------------------
// Chapter summary
// ---------------------------------------------------------------------------

export interface ChapterSummaryResult {
  summary: string;
  keyTakeaways: string[];
  generationId: string;
}

export async function generateChapterSummary(
  chapterId: string,
  userId: string,
): Promise<ChapterSummaryResult> {
  const loaded = await findChapterWithContext(chapterId, userId);
  if (!loaded) throw new AiError("provider", "Chapter not found");
  if (loaded.chapter.wordCount === 0) {
    throw new AiError("provider", "There is nothing to summarize yet");
  }

  const project = await findOwnedProjectWithPlan(loaded.chapter.projectId, userId);
  if (!project) throw new AiError("provider", "Project not found");

  const prompt = buildChapterSummaryPrompt({
    project: project.project,
    chapter: loaded.chapter,
  });

  const result = await runStructuredGeneration({
    userId,
    projectId: loaded.chapter.projectId,
    kind: "chapter-summary-generation",
    targetId: chapterId,
    promptVersion: CHAPTER_SUMMARY_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: chapterSummaryOutputSchema,
    maxTokens: 2000,
    persist: async (output) => {
      await persistChapterSummary(chapterId, userId, output.summary);
      return output;
    },
  });

  return {
    summary: result.output.summary,
    keyTakeaways: result.output.keyTakeaways,
    generationId: result.generationId,
  };
}

// ---------------------------------------------------------------------------
// Selection editing
// ---------------------------------------------------------------------------

const EDIT_KINDS: Record<EditAction, GenerationKind> = {
  rewrite: "rewrite-selection",
  expand: "expand-selection",
  shorten: "shorten-selection",
  simplify: "simplify-selection",
  strengthen: "strengthen-selection",
  tone: "tone-adjustment",
  clarity: "clarity-improvement",
  grammar: "grammar-improvement",
};

export interface EditSuggestionResult {
  /** The proposal, as rich text ready to drop into the editor. */
  revised: string;
  explanation: string;
  generationId: string;
}

/**
 * Propose an edit to a passage the author highlighted.
 *
 * Nothing is written. The suggestion goes back to the browser, the author
 * reads it beside their original, and only an explicit acceptance turns it
 * into a chapter save with the usual version check. There is deliberately
 * no path by which an editing action mutates the manuscript on its own.
 *
 * The selection is checked against the stored chapter before it is sent.
 * A client could otherwise pass any text it liked as "the selection" and
 * have it processed under this project's context — which is both a way to
 * launder arbitrary prompts through a book's context and a way to spend
 * someone's usage allowance on text that is not in their book.
 */
export async function generateSelectionEdit(params: {
  chapterId: string;
  userId: string;
  action: EditAction;
  selection: string;
  instructions?: string | null;
}): Promise<EditSuggestionResult> {
  const loaded = await findChapterWithContext(params.chapterId, params.userId);
  if (!loaded) throw new AiError("provider", "Chapter not found");

  const project = await findOwnedProjectWithPlan(loaded.chapter.projectId, params.userId);
  if (!project) throw new AiError("provider", "Project not found");

  const plain = richTextToPlainText(loaded.chapter.content);
  const { before, after, found } = locateSelection(plain, params.selection);
  if (!found) {
    throw new AiError(
      "provider",
      "That selection is not part of this chapter — reload and select again",
    );
  }

  const profile = await findWritingProfile(loaded.chapter.projectId, params.userId);
  const prompt = buildSelectionEditPrompt({
    project: project.project,
    profile,
    chapter: loaded.chapter,
    action: params.action,
    selection: params.selection,
    contextBefore: before,
    contextAfter: after,
    instructions: params.instructions ?? null,
  });

  const result = await runStructuredGeneration({
    userId: params.userId,
    projectId: loaded.chapter.projectId,
    kind: EDIT_KINDS[params.action],
    targetId: params.chapterId,
    promptVersion: SELECTION_EDIT_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: editSuggestionOutputSchema,
    maxTokens: 4000,
    persist: async (output) => {
      const revised = sanitizeRichText(plainTextToRichText(output.revised));
      if (!revised) {
        throw new AiError("invalid-output", "The edit came back empty", { retryable: true });
      }
      return { revised, explanation: output.explanation };
    },
  });

  return {
    revised: result.persisted.revised,
    explanation: result.persisted.explanation,
    generationId: result.generationId,
  };
}

/**
 * Find the selection inside the chapter and return the text around it.
 *
 * Whitespace is normalized on both sides before matching: the browser's
 * idea of the selected string and our flattened plain text differ in
 * spacing often enough that an exact comparison would reject legitimate
 * selections constantly.
 */
export function locateSelection(
  chapterText: string,
  selection: string,
  contextChars = 600,
): { before: string; after: string; found: boolean } {
  const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
  const haystack = normalize(chapterText);
  const needle = normalize(selection);
  if (!needle) return { before: "", after: "", found: false };

  const index = haystack.indexOf(needle);
  if (index === -1) return { before: "", after: "", found: false };

  return {
    before: haystack.slice(Math.max(0, index - contextChars), index),
    after: haystack.slice(index + needle.length, index + needle.length + contextChars),
    found: true,
  };
}
