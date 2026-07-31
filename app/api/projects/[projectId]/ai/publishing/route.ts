import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  backMatterItems,
  bookDescriptions,
  bookMetadata,
  keywordCandidates,
  keywordSets,
  manuscripts,
} from "@/db/schema";
import { findOwnedProjectWithPlan } from "@/lib/db/projects";
import { listChapterSummaries } from "@/lib/db/manuscript";
import { richTextToPlainText } from "@/lib/manuscript/rich-text";
import { runStructuredGeneration } from "@/lib/ai/generation-service";
import {
  buildCategoryDirectionsPrompt,
  buildDescriptionPrompt,
  buildKeywordPrompt,
  buildMetadataReviewPrompt,
  buildReadinessSummaryPrompt,
  PUBLISHING_PROMPT_VERSIONS,
} from "@/lib/ai/prompts/publishing";
import {
  categoryDirectionsSchema,
  descriptionOutputSchema,
  keywordOutputSchema,
  metadataReviewSchema,
  readinessSummarySchema,
} from "@/lib/ai/schemas/publishing";
import { derivePublishingState } from "@/lib/publishing/publishing-service";
import { publishingAiSchema } from "@/lib/validations/publishing";
import { generationFailure, handleGeneration } from "../shared";

/**
 * The publishing AI tools, behind the shared generation gateway so they
 * share usage accounting, the duplicate-request lock, and error mapping.
 *
 * Boundaries that hold on every tool:
 * - Output is advice. A description generation stores a *draft* version
 *   the author must review and approve; keyword ideas land unselected;
 *   the other tools return their output and store nothing.
 * - The readiness summary is given the deterministic flags as data and
 *   cannot change them — AI never marks a project ready or blocked.
 * - Manual preparation works when this route is unavailable for any
 *   reason: nothing in the workspace depends on it.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return generationFailure("That request could not be read.", 400);
  }
  const parsed = publishingAiSchema.safeParse({
    ...(typeof body === "object" && body !== null ? body : {}),
    projectId,
  });
  if (!parsed.success) {
    return generationFailure("That request was not valid.", 400);
  }
  const input = parsed.data;

  return handleGeneration(projectId, async (id, userId) => {
    const db = getDb();
    const loaded = await findOwnedProjectWithPlan(id, userId);
    if (!loaded) throw new Error("NotFound");

    const chapters = await listChapterSummaries(id, userId);
    const chapterTitles = chapters.map((chapter) => chapter.title);

    // The author's own bio, when they wrote one — the only credibility
    // source a description is allowed.
    const [manuscript] = await db
      .select({ id: manuscripts.id })
      .from(manuscripts)
      .where(and(eq(manuscripts.projectId, id), eq(manuscripts.userId, userId)))
      .limit(1);
    let authorBio: string | null = null;
    if (manuscript) {
      const [bio] = await db
        .select({ content: backMatterItems.content })
        .from(backMatterItems)
        .where(
          and(
            eq(backMatterItems.manuscriptId, manuscript.id),
            eq(backMatterItems.userId, userId),
            eq(backMatterItems.itemType, "author-bio"),
            eq(backMatterItems.isEnabled, true),
          ),
        )
        .limit(1);
      authorBio = bio ? richTextToPlainText(bio.content) : null;
    }

    switch (input.tool) {
      case "description":
      case "description-revision": {
        const kind =
          input.tool === "description"
            ? ("book-description-generation" as const)
            : ("book-description-revision" as const);

        let currentDraft: string | undefined;
        if (kind === "book-description-revision") {
          if (!input.descriptionId) throw new Error("NotFound");
          const [draft] = await db
            .select()
            .from(bookDescriptions)
            .where(
              and(
                eq(bookDescriptions.id, input.descriptionId),
                eq(bookDescriptions.userId, userId),
                eq(bookDescriptions.projectId, id),
              ),
            )
            .limit(1);
          if (!draft) throw new Error("NotFound");
          currentDraft = draft.plainTextContent;
        }

        const { system, user } = buildDescriptionPrompt(kind, {
          project: loaded.project,
          plan: loaded.plan,
          authorBio,
          tonePreference: input.tonePreference ?? null,
          currentDraft,
          revisionInstruction: input.revisionInstruction,
        });

        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind,
          promptVersion: PUBLISHING_PROMPT_VERSIONS[kind],
          system,
          user,
          schema: descriptionOutputSchema,
          // The draft is persisted inside the gateway so a failed write
          // refunds the usage slot — and it is a *draft*: approval is a
          // separate, human action.
          persist: async (output, generationId) => {
            const paragraphs = output.full_description
              .split(/\n{2,}/)
              .map((part) => part.trim())
              .filter(Boolean)
              .map((part) => `<p>${part.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`)
              .join("");
            const plain = output.full_description;
            const row = await db.transaction(async (tx) => {
              const [latest] = await tx
                .select({ versionNumber: bookDescriptions.versionNumber })
                .from(bookDescriptions)
                .where(
                  and(
                    eq(bookDescriptions.projectId, id),
                    eq(bookDescriptions.userId, userId),
                    eq(bookDescriptions.descriptionType, "ebook"),
                  ),
                )
                .orderBy(desc(bookDescriptions.versionNumber))
                .limit(1)
                .for("update");
              await tx
                .update(bookDescriptions)
                .set({ isCurrent: 0 })
                .where(
                  and(
                    eq(bookDescriptions.projectId, id),
                    eq(bookDescriptions.userId, userId),
                    eq(bookDescriptions.descriptionType, "ebook"),
                  ),
                );
              const [inserted] = await tx
                .insert(bookDescriptions)
                .values({
                  projectId: id,
                  userId,
                  versionNumber: (latest?.versionNumber ?? 0) + 1,
                  descriptionType: "ebook",
                  content: paragraphs,
                  plainTextContent: plain,
                  characterCount: plain.length,
                  wordCount: plain.split(/\s+/).filter(Boolean).length,
                  status: "draft",
                  createdBy: "ai",
                  generationId,
                  isCurrent: 1,
                })
                .returning({
                  id: bookDescriptions.id,
                  versionNumber: bookDescriptions.versionNumber,
                });
              return inserted;
            });
            return { descriptionId: row.id, versionNumber: row.versionNumber };
          },
        });

        return {
          tool: input.tool,
          descriptionId: outcome.persisted.descriptionId,
          versionNumber: outcome.persisted.versionNumber,
          output: outcome.output,
        };
      }

      case "keywords": {
        if (!input.keywordSetId) throw new Error("NotFound");
        const [set] = await db
          .select()
          .from(keywordSets)
          .where(
            and(
              eq(keywordSets.id, input.keywordSetId),
              eq(keywordSets.userId, userId),
              eq(keywordSets.projectId, id),
            ),
          )
          .limit(1);
        if (!set) throw new Error("NotFound");

        const { system, user } = buildKeywordPrompt({
          project: loaded.project,
          plan: loaded.plan,
          chapterTitles,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "keyword-ideation",
          targetId: set.id,
          promptVersion: PUBLISHING_PROMPT_VERSIONS["keyword-ideation"],
          system,
          user,
          schema: keywordOutputSchema,
          persist: async (output) => {
            const existing = await db
              .select({ phrase: keywordCandidates.phrase })
              .from(keywordCandidates)
              .where(
                and(
                  eq(keywordCandidates.keywordSetId, set.id),
                  eq(keywordCandidates.userId, userId),
                ),
              );
            const present = new Set(existing.map((row) => row.phrase.toLowerCase()));
            const fresh = output.keyword_candidates.filter(
              (candidate) => !present.has(candidate.phrase.toLowerCase()),
            );
            if (fresh.length > 0) {
              // Candidates land unselected: ideas, never decisions.
              await db.insert(keywordCandidates).values(
                fresh.map((candidate, index) => ({
                  keywordSetId: set.id,
                  projectId: id,
                  userId,
                  phrase: candidate.phrase,
                  intent: candidate.intent,
                  source: "ai" as const,
                  rationale: candidate.rationale,
                  relevanceScore: Math.round(candidate.relevance),
                  specificityScore: Math.round(candidate.specificity),
                  prohibitedRisk: candidate.risk_flag.trim() || null,
                  selected: 0,
                  sortOrder: present.size + index,
                })),
              );
            }
            return {
              added: fresh.length,
              skipped: output.keyword_candidates.length - fresh.length,
            };
          },
        });
        return { tool: input.tool, ...outcome.persisted, output: outcome.output };
      }

      case "category-directions": {
        const { system, user } = buildCategoryDirectionsPrompt({
          project: loaded.project,
          plan: loaded.plan,
          chapterTitles,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "category-directions",
          promptVersion: PUBLISHING_PROMPT_VERSIONS["category-directions"],
          system,
          user,
          schema: categoryDirectionsSchema,
          persist: async (output) => output,
        });
        return { tool: input.tool, output: outcome.output };
      }

      case "metadata-review": {
        const [metadata] = await db
          .select()
          .from(bookMetadata)
          .where(and(eq(bookMetadata.projectId, id), eq(bookMetadata.userId, userId)))
          .limit(1);
        const [currentDescription] = await db
          .select({ plainTextContent: bookDescriptions.plainTextContent })
          .from(bookDescriptions)
          .where(
            and(
              eq(bookDescriptions.projectId, id),
              eq(bookDescriptions.userId, userId),
              eq(bookDescriptions.isCurrent, 1),
            ),
          )
          .limit(1);

        const summary = metadata
          ? [
              `title: ${metadata.bookTitle ?? "(empty)"}`,
              `subtitle: ${metadata.subtitle ?? "(empty)"}`,
              `author: ${metadata.authorName ?? "(empty)"}`,
              `series: ${metadata.seriesName ?? "(none)"} #${metadata.seriesNumber ?? "-"}`,
              `edition: ${metadata.editionNumber ?? "-"}`,
              `publisher: ${metadata.publisherName ?? "(none)"}`,
              `language: ${metadata.language}`,
            ].join("\n")
          : "(no metadata saved yet)";

        const { system, user } = buildMetadataReviewPrompt({
          metadataSummary: summary,
          manuscriptTitle: loaded.project.selectedTitle ?? loaded.project.title,
          descriptionExcerpt: currentDescription?.plainTextContent.slice(0, 1500) ?? null,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "metadata-review",
          promptVersion: PUBLISHING_PROMPT_VERSIONS["metadata-review"],
          system,
          user,
          schema: metadataReviewSchema,
          persist: async (output) => output,
        });
        return { tool: input.tool, output: outcome.output };
      }

      case "readiness-summary": {
        const derived = await derivePublishingState(id, userId);
        const stateSummary = Object.entries(derived.state)
          .map(([key, value]) => `${key}: ${value ? "done" : "not done"}`)
          .join("\n");
        const issuesSummary =
          derived.issues.map((issue) => `${issue.severity}: ${issue.message}`).join("\n") ||
          "(none)";

        const { system, user } = buildReadinessSummaryPrompt({
          stateSummary,
          issuesSummary,
        });
        const outcome = await runStructuredGeneration({
          userId,
          projectId: id,
          kind: "readiness-summary",
          promptVersion: PUBLISHING_PROMPT_VERSIONS["readiness-summary"],
          system,
          user,
          schema: readinessSummarySchema,
          persist: async (output) => output,
        });
        return { tool: input.tool, output: outcome.output };
      }
    }
  });
}
