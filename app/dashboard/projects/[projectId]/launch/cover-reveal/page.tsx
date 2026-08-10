import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { launchAssets, launchMilestones, socialCampaigns } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LaunchNav } from "@/components/launch/nav";
import { CreateSocialCampaignForm } from "@/components/launch/campaign-forms";
import {
  CoverRevealDraftButton,
  CoverRevealMilestoneForm,
} from "@/components/launch/cover-reveal-tools";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Cover Reveal" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const base = `/dashboard/projects/${projectId}/launch`;
  const db = getDb();

  const [milestone] = await db
    .select()
    .from(launchMilestones)
    .where(
      and(
        eq(launchMilestones.launchProfileId, profile.id),
        eq(launchMilestones.userId, userId),
        eq(launchMilestones.milestoneKey, "cover_reveal"),
      ),
    )
    .limit(1);

  const revealAssets = await db
    .select()
    .from(launchAssets)
    .where(
      and(
        eq(launchAssets.launchProfileId, profile.id),
        eq(launchAssets.userId, userId),
        eq(launchAssets.assetType, "cover_reveal_graphic"),
      ),
    );

  const [revealCampaign] = await db
    .select()
    .from(socialCampaigns)
    .where(
      and(
        eq(socialCampaigns.launchProfileId, profile.id),
        eq(socialCampaigns.userId, userId),
        eq(socialCampaigns.campaignType, "cover_reveal"),
      ),
    )
    .limit(1);

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Cover reveal</h1>
      <LaunchNav projectId={projectId} current="/cover-reveal" />
      <p className="text-muted-foreground text-sm">
        A cover reveal is optional. This page ties together the moment (a milestone), the
        graphic (an asset), and the copy (a social campaign) — all stored through the same
        records the rest of the workspace uses.
      </p>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. The moment</CardTitle>
          <CardDescription>
            {milestone
              ? `Milestone status: ${milestone.status}${
                  milestone.targetDate
                    ? ` · planned ${milestone.targetDate.toLocaleDateString()}`
                    : ""
                }`
              : "The cover-reveal milestone is created with your timeline."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {milestone ? (
            <CoverRevealMilestoneForm
              milestoneId={milestone.id}
              targetDate={
                milestone.targetDate ? milestone.targetDate.toISOString().slice(0, 10) : null
              }
              status={milestone.status}
            />
          ) : (
            <p className="text-sm">
              Generate your timeline first —{" "}
              <Link href={`${base}/timeline`} className="underline">
                open the timeline
              </Link>
              . (Cover reveals belong to launches with a social channel and a promotion stage.)
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">2. The graphic</CardTitle>
          <CardDescription>
            Track the reveal graphic as an asset — a status and a link are enough.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {revealAssets.length > 0 ? (
            <ul className="space-y-1">
              {revealAssets.map((asset) => (
                <li key={asset.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1">{asset.title}</span>
                  <Badge variant={asset.status === "approved" ? "default" : "secondary"}>
                    {asset.status.replace(/_/g, " ")}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">No cover-reveal graphic tracked yet.</p>
          )}
          <Link href={`${base}/assets`} className="underline">
            Manage assets
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">3. The copy</CardTitle>
          <CardDescription>
            Reveal posts live in a dedicated social campaign, one caption per platform.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {revealCampaign ? (
            <p className="text-sm">
              <Link href={`${base}/social/${revealCampaign.id}`} className="underline">
                Open the &ldquo;{revealCampaign.name}&rdquo; campaign
              </Link>
            </p>
          ) : (
            <CreateSocialCampaignForm
              projectId={projectId}
              presetType="cover_reveal"
              presetName="Cover reveal"
            />
          )}
          <CoverRevealDraftButton projectId={projectId} />
        </CardContent>
      </Card>
    </div>
  );
}
