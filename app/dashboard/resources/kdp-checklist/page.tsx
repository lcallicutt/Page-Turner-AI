import type { Metadata } from "next";
import Link from "next/link";
import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { listOwnedProjects } from "@/lib/db/projects";
import { listActiveRequirements } from "@/lib/publishing/requirements/requirement-service";
import {
  CHECKLIST_SECTIONS,
  CHECKLIST_DEFINITIONS,
} from "@/lib/publishing/checklist-definitions";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "KDP Publishing Checklist" };

/**
 * Resource #4: the KDP Publishing Checklist. The interactive version
 * lives inside each project's publishing workspace; this page is the
 * vault entry — an overview of every section and step, the current
 * requirement references with their sources and verification dates, and
 * the way in.
 */
export default async function KdpChecklistResourcePage() {
  await requireAuth();
  const userId = await getCurrentUserId();
  if (!userId) return null;

  const projects = await listOwnedProjects(userId);
  const references = await listActiveRequirements({});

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
        <h1 className="mt-2 text-2xl font-bold tracking-tight">KDP Publishing Checklist</h1>
        <p className="text-muted-foreground mt-1">
          Every step to get your finished ebook onto Amazon KDP, in order, with nothing missed.
          The interactive version lives in your project&apos;s publishing workspace and adapts
          to the formats you choose.
        </p>
      </div>

      <Card className="border-amber-300 dark:border-amber-900">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Requirements change</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          Amazon&apos;s policies, formats, and terms are theirs to change. Every rule this
          checklist references links to its official source with a last-verified date — confirm
          the current requirement there before you publish.
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open your interactive checklist</CardTitle>
          <CardDescription>Pick the book you are publishing.</CardDescription>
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
                  <Link href={`/dashboard/projects/${project.id}/publishing/kdp-checklist`}>
                    Continue publishing preparation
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
            {CHECKLIST_DEFINITIONS.length} steps across {CHECKLIST_SECTIONS.length} sections.
            Format-specific steps appear only for the formats you select.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-2 text-sm sm:grid-cols-2">
            {CHECKLIST_SECTIONS.map((section) => (
              <li key={section.key} className="rounded-md border px-3 py-2">
                <span className="font-medium">{section.title}</span>
                <span className="text-muted-foreground block text-xs">
                  {CHECKLIST_DEFINITIONS.filter((item) => item.section === section.key).length}{" "}
                  steps
                </span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Official sources</h2>
        {references.map((reference) => (
          <RequirementNote key={reference.id} reference={reference} />
        ))}
        {references.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            References are seeded when a project starts publishing preparation.
          </p>
        ) : null}
      </div>
    </div>
  );
}
