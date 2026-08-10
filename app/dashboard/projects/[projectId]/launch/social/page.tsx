import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { socialCampaigns } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LaunchNav } from "@/components/launch/nav";
import { CreateSocialCampaignForm } from "@/components/launch/campaign-forms";
import { loadLaunchPage } from "@/lib/launch/page-guard";
import { SOCIAL_PROMPTS } from "@/lib/launch/social-templates";

export const metadata: Metadata = { title: "Launch Social" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);

  const campaigns = await getDb()
    .select()
    .from(socialCampaigns)
    .where(and(eq(socialCampaigns.projectId, projectId), eq(socialCampaigns.userId, userId)))
    .orderBy(asc(socialCampaigns.createdAt));

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Social campaigns</h1>
      <LaunchNav projectId={projectId} current="/social" />
      <p className="text-muted-foreground text-sm">
        Posts are prepared here and published by you in your own accounts — no platform is
        connected and nothing posts from this product.
      </p>

      {campaigns.length === 0 ? (
        <p className="text-muted-foreground text-sm">No social campaigns yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {campaigns.map((campaign) => (
            <li key={campaign.id}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="text-base">{campaign.name}</CardTitle>
                  <CardDescription>
                    {campaign.campaignType.replace(/_/g, " ")} ·{" "}
                    {campaign.selectedPlatforms.join(", ")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{campaign.status.replace(/_/g, " ")}</Badge>
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={`/dashboard/projects/${projectId}/launch/social/${campaign.id}`}
                    >
                      Open campaign
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create a campaign</CardTitle>
        </CardHeader>
        <CardContent>
          <CreateSocialCampaignForm projectId={projectId} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">30 post prompts to start from</CardTitle>
          <CardDescription>
            Editable starting points — personalize every one. None contains a claim you have not
            made.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SOCIAL_PROMPTS.map((prompt) => (
              <li key={prompt.key} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{prompt.title}</span>
                  <Badge variant="outline">{prompt.contentType.replace(/_/g, " ")}</Badge>
                </div>
                <p className="text-muted-foreground mt-1 text-xs">{prompt.prompt}</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
