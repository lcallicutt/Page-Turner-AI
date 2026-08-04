import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PublishingNav } from "@/components/publishing/nav";
import { StartPublishingButton } from "@/components/publishing/start-button";
import { FormatSelector } from "@/components/publishing/format-selector";
import { loadPublishingPage } from "@/lib/publishing/page-guard";
import {
  checkPublishingEntry,
  derivePublishingState,
} from "@/lib/publishing/publishing-service";
import {
  calculatePublishingCompletion,
  nextPublishingAction,
} from "@/lib/publishing/readiness";

export const metadata: Metadata = { title: "Publishing Preparation" };

/**
 * The publishing overview: entry gate, format selection, the three
 * readiness concepts, and the next action — all derived from saved rows.
 */
export default async function PublishingPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { userId, project, profile } = await loadPublishingPage(projectId);
  const base = `/dashboard/projects/${projectId}`;

  const entry = await checkPublishingEntry(projectId, userId);
  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-8">
        <h1 className="text-2xl font-semibold">Publishing preparation</h1>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {entry.eligible ? "Ready when you are" : "A couple of things first"}
            </CardTitle>
            <CardDescription>
              Publishing preparation works from an exported manuscript.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="space-y-1 text-sm">
              <li>
                {entry.hasManuscript ? "✓ Manuscript exists" : "· Start your manuscript first"}
              </li>
              <li>
                {entry.hasExport
                  ? "✓ A successful export exists"
                  : "· Generate at least one export"}
              </li>
            </ul>
            {entry.eligible ? (
              <StartPublishingButton projectId={projectId} />
            ) : (
              <Button asChild variant="outline">
                <Link href={entry.hasManuscript ? `${base}/exports/new` : `${base}/manuscript`}>
                  {entry.hasManuscript ? "Create an export" : "Open the writing studio"}
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const derived = await derivePublishingState(projectId, userId);
  const percent = Math.round(calculatePublishingCompletion(derived.state) * 100);
  const next = nextPublishingAction(derived.state, base, {
    blockingFindingsCount: derived.blockingFindingsCount,
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <header>
        <h1 className="text-2xl font-semibold">{project.selectedTitle ?? project.title}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Publishing preparation · status: {profile.publishingStatus.replace(/_/g, " ")}
        </p>
      </header>
      <PublishingNav projectId={projectId} current="" />

      <Card className="border-primary/40 bg-primary/5">
        <CardHeader>
          <CardTitle className="text-base">Next: {next.label}</CardTitle>
        </CardHeader>
        <CardContent>
          <Button asChild size="sm">
            <Link href={next.href}>Go</Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Where you stand</CardTitle>
          <CardDescription>
            Three separate things: preparation progress, whether the book is ready to upload,
            and whether a live listing has been verified.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={percent} aria-label={`Preparation ${percent} percent complete`} />
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="secondary">Preparation {percent}%</Badge>
            <Badge variant={derived.readyForUpload ? "default" : "outline"}>
              {derived.readyForUpload ? "Ready for upload" : "Not yet ready for upload"}
            </Badge>
            <Badge variant={derived.publishedVerified ? "default" : "outline"}>
              {derived.publishedVerified ? "Published & verified" : "Not verified live"}
            </Badge>
          </div>
          {derived.issues.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {derived.issues.map((issue, index) => (
                <li key={index}>
                  <Link href={issue.href} className="hover:underline">
                    <Badge
                      variant={issue.severity === "blocking" ? "destructive" : "secondary"}
                      className="mr-2"
                    >
                      {issue.severity}
                    </Badge>
                    {issue.message}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Formats</CardTitle>
          <CardDescription>
            Which editions you are preparing. The checklist adapts to this.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormatSelector projectId={projectId} initial={profile.formats} />
        </CardContent>
      </Card>
    </div>
  );
}
