import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { listTitleOptions } from "@/lib/db/ai";
import { getUsageSummary } from "@/lib/ai/usage-service";
import { GenerateButton } from "@/components/ai/generate-button";
import { TitlePanel, type TitleOptionView } from "@/components/ai/title-panel";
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
  title: "Title Generator",
};

export default async function TitlesPage({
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

  const [options, usage] = await Promise.all([
    listTitleOptions(projectId, userId),
    getUsageSummary(userId),
  ]);

  const views: TitleOptionView[] = options.map((option) => ({
    id: option.id,
    title: option.title,
    subtitle: option.subtitle,
    style: option.style,
    rationale: option.rationale,
    selected: option.selectedAt !== null,
  }));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Title Generator</h1>
        <p className="text-muted-foreground max-w-prose">
          Generate ten title-and-subtitle options for{" "}
          <span className="text-foreground font-medium">{project.title}</span> across different
          naming styles, or write your own. Your choice becomes the book&apos;s working cover
          title.
        </p>
        {project.selectedTitle && (
          <p className="text-sm">
            Current choice: <span className="font-medium">{project.selectedTitle}</span>
            {project.selectedSubtitle && (
              <span className="text-muted-foreground"> — {project.selectedSubtitle}</span>
            )}
          </p>
        )}
      </div>

      <UsageSummaryCard usage={usage} />

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">
              {views.length === 0 ? "Generate title options" : "Generate more options"}
            </h2>
          </CardTitle>
          <CardDescription>
            {views.length === 0
              ? "Builds on your planning answers and your accepted positioning, when you have one."
              : "Each run adds ten more options. Earlier options and your current selection stay put."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GenerateButton
            endpoint={`/api/projects/${projectId}/ai/titles`}
            label={views.length === 0 ? "Generate 10 title options" : "Generate 10 more"}
            disabled={usage.remaining === 0}
            disabledReason="You've used this month's AI generations. Your allowance resets at the start of next month."
          />
        </CardContent>
      </Card>

      <TitlePanel
        projectId={projectId}
        options={views}
        selectedTitle={project.selectedTitle}
        selectedSubtitle={project.selectedSubtitle}
      />

      {project.selectedTitle && (
        <div>
          <Button asChild>
            <Link href={`/dashboard/projects/${projectId}/outline`}>
              Continue to outline builder
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
