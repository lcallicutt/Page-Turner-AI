import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { socialCampaigns, socialPosts } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LaunchNav } from "@/components/launch/nav";
import {
  AddSocialPostForm,
  GenerateCampaignDraftsButton,
  SocialPostEditor,
} from "@/components/launch/social-post-editor";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Social Campaign" };

export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; campaignId: string }>;
}) {
  const { projectId, campaignId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const db = getDb();

  const [campaign] = await db
    .select()
    .from(socialCampaigns)
    .where(
      and(
        eq(socialCampaigns.id, campaignId),
        eq(socialCampaigns.projectId, projectId),
        eq(socialCampaigns.userId, userId),
      ),
    )
    .limit(1);
  if (!campaign) notFound();

  const posts = await db
    .select()
    .from(socialPosts)
    .where(and(eq(socialPosts.socialCampaignId, campaign.id), eq(socialPosts.userId, userId)))
    .orderBy(
      asc(socialPosts.postKey),
      asc(socialPosts.platform),
      desc(socialPosts.versionNumber),
    );

  const current = posts.filter((post) => post.isCurrent === 1);
  const priorByPost = new Map<string, typeof posts>();
  for (const post of posts) {
    if (post.isCurrent === 1) continue;
    const key = `${post.postKey}:${post.platform}`;
    const list = priorByPost.get(key) ?? [];
    list.push(post);
    priorByPost.set(key, list);
  }

  const byPostKey = new Map<string, typeof current>();
  for (const post of current) {
    const list = byPostKey.get(post.postKey) ?? [];
    list.push(post);
    byPostKey.set(post.postKey, list);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">{campaign.name}</h1>
      <LaunchNav projectId={projectId} current="/social" />
      <p className="text-muted-foreground text-sm">
        {campaign.campaignType.replace(/_/g, " ")} · platforms:{" "}
        {campaign.selectedPlatforms.join(", ")}. A platform adaptation produces a genuinely
        different post, not the same text with the platform renamed.
      </p>

      <GenerateCampaignDraftsButton projectId={projectId} campaignId={campaign.id} />

      {byPostKey.size === 0 ? (
        <p className="text-muted-foreground text-sm">
          No posts yet — add one below or generate campaign drafts.
        </p>
      ) : (
        Array.from(byPostKey.entries()).map(([postKey, keyPosts]) => (
          <Card key={postKey}>
            <CardHeader>
              <CardTitle className="text-base">{postKey.replace(/[-_]/g, " ")}</CardTitle>
              <CardDescription>
                {keyPosts.length} platform version{keyPosts.length === 1 ? "" : "s"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {keyPosts.map((post) => {
                const prior = priorByPost.get(`${post.postKey}:${post.platform}`) ?? [];
                return (
                  <div
                    key={post.id}
                    className="space-y-2 border-t pt-4 first:border-t-0 first:pt-0"
                  >
                    <SocialPostEditor
                      projectId={projectId}
                      campaignId={campaign.id}
                      platforms={campaign.selectedPlatforms}
                      post={{
                        id: post.id,
                        postKey: post.postKey,
                        platform: post.platform,
                        contentType: post.contentType,
                        caption: post.caption,
                        headline: post.headline,
                        callToAction: post.callToAction,
                        hashtags: post.hashtags,
                        visualDirection: post.visualDirection,
                        scheduledFor: post.scheduledFor
                          ? post.scheduledFor.toISOString().slice(0, 10)
                          : null,
                        status: post.status,
                        versionNumber: post.versionNumber,
                        createdBy: post.createdBy,
                      }}
                    />
                    {prior.length > 0 ? (
                      <details className="text-sm">
                        <summary className="text-muted-foreground cursor-pointer text-xs">
                          Earlier versions ({prior.length})
                        </summary>
                        <ul className="text-muted-foreground mt-2 space-y-2">
                          {prior.map((version) => (
                            <li key={version.id} className="rounded-md border p-2">
                              <p className="text-xs font-medium">
                                v{version.versionNumber} · {version.createdBy} ·{" "}
                                {version.createdAt.toLocaleDateString()}
                              </p>
                              <p className="mt-1 line-clamp-3 text-xs whitespace-pre-wrap">
                                {version.caption}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add a post</CardTitle>
        </CardHeader>
        <CardContent>
          <AddSocialPostForm campaignId={campaign.id} platforms={campaign.selectedPlatforms} />
        </CardContent>
      </Card>
    </div>
  );
}
