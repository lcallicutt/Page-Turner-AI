import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { emailCampaigns, emailMessages } from "@/db/schema";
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
import { CreateEmailCampaignForm } from "@/components/launch/campaign-forms";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Launch Emails" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const db = getDb();

  const campaigns = await db
    .select()
    .from(emailCampaigns)
    .where(and(eq(emailCampaigns.projectId, projectId), eq(emailCampaigns.userId, userId)))
    .orderBy(asc(emailCampaigns.createdAt));

  const counts = await db
    .select({
      campaignId: emailMessages.emailCampaignId,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(emailMessages)
    .where(
      and(
        eq(emailMessages.projectId, projectId),
        eq(emailMessages.userId, userId),
        eq(emailMessages.isCurrent, 1),
      ),
    )
    .groupBy(emailMessages.emailCampaignId);
  const countById = new Map(counts.map((row) => [row.campaignId, row.count]));

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Email campaigns</h1>
      <LaunchNav projectId={projectId} current="/emails" />
      <p className="text-muted-foreground text-sm">
        Content is prepared here and sent from your own email platform — no provider is
        connected and nothing sends from this product.
      </p>

      {campaigns.length === 0 ? (
        <p className="text-muted-foreground text-sm">No email campaigns yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {campaigns.map((campaign) => (
            <li key={campaign.id}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="text-base">{campaign.name}</CardTitle>
                  <CardDescription>
                    {campaign.campaignType.replace(/_/g, " ")} ·{" "}
                    {countById.get(campaign.id) ?? 0} message
                    {(countById.get(campaign.id) ?? 0) === 1 ? "" : "s"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{campaign.status.replace(/_/g, " ")}</Badge>
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={`/dashboard/projects/${projectId}/launch/emails/${campaign.id}`}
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
          <CardDescription>
            The seven-email sequence seeds honest starting points you rewrite in your own voice.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateEmailCampaignForm projectId={projectId} />
        </CardContent>
      </Card>
    </div>
  );
}
