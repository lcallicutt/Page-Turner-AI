import type { Metadata } from "next";
import Link from "next/link";
import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { listOwnedProjects } from "@/lib/db/projects";
import { SOCIAL_PROMPTS } from "@/lib/launch/social-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Social Media Launch Pack" };

const CAMPAIGN_GROUPS: [string, string][] = [
  ["cover_reveal", "Cover reveal"],
  ["countdown", "Countdown"],
  ["launch_week", "Launch week"],
  ["launch_day", "Launch day"],
  ["post_launch", "Post-launch"],
  ["evergreen", "Evergreen"],
];

/**
 * Resource #6: the Social Media Launch Pack — 30 editable prompts,
 * grouped by campaign moment. The interactive version lives in each
 * project's social campaigns.
 */
export default async function SocialLaunchPackResourcePage() {
  await requireAuth();
  const userId = await getCurrentUserId();
  if (!userId) return null;

  const projects = await listOwnedProjects(userId);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <nav className="text-sm">
          <Link
            href="/dashboard/resources"
            className="text-muted-foreground hover:text-foreground"
          >
            ← Back to the Resource Vault
          </Link>
        </nav>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Social Media Launch Pack</h1>
        <p className="text-muted-foreground mt-1">
          30 post prompts covering the whole launch arc. Each is a starting point you
          personalize — none contains a claim you have not made, and everything is posted by you
          from your own accounts.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Use it in your project</CardTitle>
          <CardDescription>
            Build platform-specific posts in your project&apos;s social campaigns.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {projects.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              You do not have any books yet.{" "}
              <Link href="/dashboard/projects/new" className="underline">
                Start one
              </Link>
              .
            </p>
          ) : (
            projects.map((project) => (
              <div
                key={project.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
              >
                <span className="min-w-0 flex-1 font-medium">{project.title}</span>
                <Badge variant="secondary">{project.progressPercentage}%</Badge>
                <Button asChild size="sm">
                  <Link href={`/dashboard/projects/${project.id}/launch/social`}>
                    Open social campaigns
                  </Link>
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {CAMPAIGN_GROUPS.map(([key, title]) => {
        const prompts = SOCIAL_PROMPTS.filter((prompt) => prompt.campaignType === key);
        if (prompts.length === 0) return null;
        return (
          <Card key={key}>
            <CardHeader>
              <CardTitle className="text-base">
                {title} ({prompts.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2 text-sm sm:grid-cols-2">
                {prompts.map((prompt) => (
                  <li key={prompt.key} className="rounded-md border px-3 py-2">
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
        );
      })}

      <Card className="border-amber-300 dark:border-amber-900">
        <CardHeader>
          <CardTitle className="text-base">Adapting posts per platform</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-2 text-sm">
          <p>
            A good adaptation is a genuinely different post — a LinkedIn post and an Instagram
            caption for the same moment differ in tone, length, and structure, not just the
            platform name.
          </p>
          <p>
            Character limits, hashtag conventions, and format rules change without notice —
            treat all limits as guidance and check the platform before posting. Reviewed August
            2026.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
