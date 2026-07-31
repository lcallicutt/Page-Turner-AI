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
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { derivePublishingState } from "@/lib/publishing/publishing-service";
import { calculatePublishingCompletion, PUBLISHING_WEIGHTS } from "@/lib/publishing/readiness";

export const metadata: Metadata = { title: "Publishing Readiness" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const derived = await derivePublishingState(projectId, userId);
  const percent = Math.round(calculatePublishingCompletion(derived.state) * 100);
  const rows: [keyof typeof derived.state, string, number][] = [
    ["formatSelected", "Formats selected", PUBLISHING_WEIGHTS.formatSelected],
    [
      "finalExportSelected",
      "Validated final export selected",
      PUBLISHING_WEIGHTS.finalExportSelected,
    ],
    ["metadataComplete", "Metadata completed", PUBLISHING_WEIGHTS.metadataComplete],
    ["descriptionApproved", "Description approved", PUBLISHING_WEIGHTS.descriptionApproved],
    ["keywordsSelected", "Keywords selected", PUBLISHING_WEIGHTS.keywordsSelected],
    ["categoriesSelected", "Categories selected", PUBLISHING_WEIGHTS.categoriesSelected],
    ["pricingReviewed", "Pricing reviewed", PUBLISHING_WEIGHTS.pricingReviewed],
    ["isbnDecided", "ISBN decision recorded", PUBLISHING_WEIGHTS.isbnDecided],
    ["filesVerified", "Files verified", PUBLISHING_WEIGHTS.filesVerified],
    ["checklistComplete", "KDP checklist complete", PUBLISHING_WEIGHTS.checklistComplete],
    ["proofReviewed", "Preview or proof reviewed", PUBLISHING_WEIGHTS.proofReviewed],
    ["listingVerified", "Live listing verified", PUBLISHING_WEIGHTS.listingVerified],
    [
      "authorCentralComplete",
      "Author Central complete",
      PUBLISHING_WEIGHTS.authorCentralComplete,
    ],
  ];
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Readiness</h1>
      <PublishingNav projectId={projectId} current="/readiness" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Preparation progress: {percent}%</CardTitle>
          <CardDescription>
            Computed from saved work, never from anything a browser claimed. Weights are
            documented in docs/publishing-readiness.md.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={percent} aria-label={`Preparation ${percent} percent`} />
          <ul className="space-y-1 text-sm">
            {rows.map(([key, label, weight]) => (
              <li key={key} className="flex items-center gap-2">
                <Badge variant={derived.state[key] ? "default" : "outline"}>
                  {derived.state[key] ? "done" : "open"}
                </Badge>
                <span className="flex-1">{label}</span>
                <span className="text-muted-foreground text-xs">
                  {Math.round(weight * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
