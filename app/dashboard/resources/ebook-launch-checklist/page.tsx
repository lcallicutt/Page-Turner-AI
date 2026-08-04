import type { Metadata } from "next";
import Link from "next/link";
import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { listOwnedProjects } from "@/lib/db/projects";
import { LAUNCH_TASK_DEFINITIONS, STAGE_OFFSETS } from "@/lib/launch/timeline-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Ebook Launch Checklist" };

const SECTIONS: [string, string][] = [
  ["strategy", "Strategy"],
  ["book-listing", "Book and listing"],
  ["assets", "Launch assets"],
  ["email", "Email campaign"],
  ["social", "Social campaign"],
  ["outreach", "Launch team and outreach"],
  ["launch-day", "Launch day"],
  ["post-launch", "Post-launch"],
];

const stageCount = (type: keyof typeof STAGE_OFFSETS) =>
  (Object.values(STAGE_OFFSETS[type]) as (number | null)[]).filter((offset) => offset !== null)
    .length;

const PLAN_TYPES: { type: keyof typeof STAGE_OFFSETS; name: string; line: string }[] = [
  {
    type: "30_day",
    name: "30-day plan",
    line: "A full month of runway across all seven stages, from foundation to ongoing promotion.",
  },
  {
    type: "14_day",
    name: "14-day plan",
    line: "The same stages compressed into two focused weeks.",
  },
  {
    type: "7_day",
    name: "7-day plan",
    line: "One intense week — realistic when your assets already exist.",
  },
  {
    type: "same_day",
    name: "Same-day plan",
    line: "Foundation, preparation, and promotion all land on launch day; no countdown.",
  },
  {
    type: "evergreen",
    name: "Evergreen plan",
    line: "No launch day at all — ongoing promotion paced from a start date.",
  },
];

/**
 * Resource #3: the Ebook Launch Checklist. The interactive version lives
 * in each project's launch workspace; this page is the vault entry — an
 * honest overview of the sections, the plan types, and the way in.
 */
export default async function EbookLaunchChecklistResourcePage() {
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
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Ebook Launch Checklist</h1>
        <p className="text-muted-foreground mt-1">
          Every step from pre-launch preparation to post-launch follow-through, in order. This
          is an interactive resource — it lives inside your project&apos;s launch workspace,
          adapts to the channels you choose, and saves your progress. There is nothing to
          download.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open your interactive checklist</CardTitle>
          <CardDescription>Pick the book you are launching.</CardDescription>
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
                  <Link href={`/dashboard/projects/${project.id}/launch/checklist`}>
                    Continue launch planning
                  </Link>
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">What the checklist covers</CardTitle>
          <CardDescription>
            {LAUNCH_TASK_DEFINITIONS.length} steps across {SECTIONS.length} sections.
            Channel-specific steps appear only for the channels you select.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-2 text-sm sm:grid-cols-2">
            {SECTIONS.map(([key, title]) => (
              <li key={key} className="rounded-md border px-3 py-2">
                <span className="font-medium">{title}</span>
                <span className="text-muted-foreground block text-xs">
                  {
                    LAUNCH_TASK_DEFINITIONS.filter((definition) => definition.section === key)
                      .length
                  }{" "}
                  steps
                </span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Five plan types</CardTitle>
          <CardDescription>
            The same checklist, paced differently. Pick the runway that fits your life — no plan
            type promises any outcome.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {PLAN_TYPES.map((plan) => (
              <li key={plan.type} className="rounded-md border px-3 py-2">
                <span className="font-medium">{plan.name}</span>{" "}
                <span className="text-muted-foreground text-xs">
                  {stageCount(plan.type)} stages
                </span>
                <span className="text-muted-foreground block text-xs">{plan.line}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mt-2 text-xs">
            A sixth option, custom, seeds the checklist core and leaves every date to you.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
