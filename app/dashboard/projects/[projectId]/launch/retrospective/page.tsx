import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { launchRetrospectives } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LaunchNav } from "@/components/launch/nav";
import { RetrospectiveForm } from "@/components/launch/retrospective-form";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Launch Retrospective" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);

  const [retro] = await getDb()
    .select()
    .from(launchRetrospectives)
    .where(
      and(
        eq(launchRetrospectives.projectId, projectId),
        eq(launchRetrospectives.userId, userId),
      ),
    )
    .limit(1);

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch retrospective</h1>
      <LaunchNav projectId={projectId} current="/retrospective" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">What actually happened</CardTitle>
          <CardDescription>
            Your own review, in your own words. AI can summarize what you recorded — it never
            invents results you did not write down.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RetrospectiveForm
            projectId={projectId}
            initial={{
              goalSummary: retro?.goalSummary ?? null,
              wins: retro?.wins ?? null,
              challenges: retro?.challenges ?? null,
              lessons: retro?.lessons ?? null,
              bestChannel: retro?.bestChannel ?? null,
              bestContent: retro?.bestContent ?? null,
              audienceFeedback: retro?.audienceFeedback ?? null,
              whatToRepeat: retro?.whatToRepeat ?? null,
              whatToChange: retro?.whatToChange ?? null,
              next30Days: retro?.next30Days ?? null,
              next90Days: retro?.next90Days ?? null,
              completed: Boolean(retro?.completedAt),
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
