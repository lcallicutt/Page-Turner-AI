import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PublishingNav } from "@/components/publishing/nav";
import { loadPublishingPage } from "@/lib/publishing/page-guard";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { keywordCandidates, keywordSets } from "@/db/schema";
import { KeywordsPanel } from "@/components/publishing/keywords-panel";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { findRequirement } from "@/lib/publishing/requirements/requirement-service";

export const metadata: Metadata = { title: "Keyword Planning" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const db = getDb();
  const sets = await db
    .select()
    .from(keywordSets)
    .where(and(eq(keywordSets.projectId, projectId), eq(keywordSets.userId, userId)))
    .orderBy(asc(keywordSets.createdAt));
  const candidates = await db
    .select()
    .from(keywordCandidates)
    .where(
      and(eq(keywordCandidates.projectId, projectId), eq(keywordCandidates.userId, userId)),
    )
    .orderBy(asc(keywordCandidates.sortOrder));
  const reference = await findRequirement("keywords.guidelines");
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Keywords</h1>
      <PublishingNav projectId={projectId} current="/keywords" />
      {reference ? <RequirementNote reference={reference} /> : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Candidate phrases</CardTitle>
          <CardDescription>
            Scores are the product&apos;s guidance, not marketplace data — no search volumes
            exist here, because none are real. Selection never guarantees discoverability.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <KeywordsPanel
            projectId={projectId}
            sets={sets
              .filter((set) => set.status !== "archived")
              .map((set) => ({
                id: set.id,
                setName: set.setName,
                format: set.format,
                status: set.status,
                candidates: candidates
                  .filter((candidate) => candidate.keywordSetId === set.id)
                  .map((candidate) => ({
                    id: candidate.id,
                    phrase: candidate.phrase,
                    intent: candidate.intent,
                    source: candidate.source,
                    rationale: candidate.rationale,
                    relevanceScore: candidate.relevanceScore,
                    specificityScore: candidate.specificityScore,
                    prohibitedRisk: candidate.prohibitedRisk,
                    selected: candidate.selected === 1,
                  })),
              }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
