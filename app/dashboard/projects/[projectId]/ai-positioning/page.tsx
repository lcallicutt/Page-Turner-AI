import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { listPositioningRecommendations } from "@/lib/db/ai";
import { getUsageSummary } from "@/lib/ai/usage-service";
import { GenerateButton } from "@/components/ai/generate-button";
import {
  PositioningPanel,
  type PositioningRecommendationView,
} from "@/components/ai/positioning-panel";
import { UsageSummaryCard } from "@/components/ai/usage-summary-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "AI Positioning",
};

export default async function AiPositioningPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();

  const [recommendations, usage] = await Promise.all([
    listPositioningRecommendations(projectId, userId),
    getUsageSummary(userId),
  ]);

  const views: PositioningRecommendationView[] = recommendations.map((rec) => ({
    id: rec.id,
    content: rec.content,
    accepted: rec.acceptedAt !== null,
    createdAtLabel: rec.createdAt.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
  }));

  const hasAccepted = views.some((view) => view.accepted);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">AI Positioning</h1>
        <p className="text-muted-foreground max-w-prose">
          Turn your planning answers into a clear market position for{" "}
          <span className="text-foreground font-medium">{project.title}</span>. The AI works
          only from what you wrote — accept the recommendation that rings true, or regenerate
          for another take.
        </p>
      </div>

      <UsageSummaryCard usage={usage} />

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">
              {views.length === 0 ? "Generate your positioning" : "Want another take?"}
            </h2>
          </CardTitle>
          <CardDescription>
            {views.length === 0
              ? "Uses your Book Vision, Reader Avatar, and Positioning answers. The more complete they are, the sharper the recommendation."
              : "Regenerating adds a new recommendation — accepted work is never overwritten."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GenerateButton
            endpoint={`/api/projects/${projectId}/ai/positioning`}
            label={
              views.length === 0
                ? "Generate positioning recommendation"
                : "Generate another recommendation"
            }
            disabled={usage.remaining === 0}
            disabledReason="You've used this month's AI generations. Your allowance resets at the start of next month."
          />
        </CardContent>
      </Card>

      <PositioningPanel projectId={projectId} recommendations={views} />

      {hasAccepted && (
        <div>
          <Button asChild>
            <Link href={`/dashboard/projects/${projectId}/titles`}>
              Continue to title generation
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
