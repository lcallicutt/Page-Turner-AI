import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { formatProfiles } from "@/db/schema";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { countFindings } from "@/lib/manuscript/findings-service";
import { StartExportForm } from "@/components/exports/start-export-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "New Export" };

export default async function NewExportPage({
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

  const manuscript = await findManuscript(projectId, userId);
  if (!manuscript) notFound();

  const [findings, [profile]] = await Promise.all([
    countFindings(manuscript.id, userId),
    getDb()
      .select({ profileName: formatProfiles.profileName })
      .from(formatProfiles)
      .where(and(eq(formatProfiles.projectId, projectId), eq(formatProfiles.userId, userId)))
      .limit(1),
  ]);

  const base = `/dashboard/projects/${projectId}`;

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <nav className="text-sm">
        <Link href={`${base}/exports`} className="text-muted-foreground hover:text-foreground">
          ← Back to exports
        </Link>
      </nav>

      <header>
        <h1 className="text-2xl font-semibold">Export your book</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Using {profile ? profile.profileName : "the default formatting"}.{" "}
          <Link href={`${base}/manuscript/formatting`} className="underline">
            Change it
          </Link>
          .
        </p>
      </header>

      <StartExportForm projectId={projectId} blockingFindings={findings.blocking} />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">What happens next</CardTitle>
          <CardDescription>So there are no surprises.</CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-2 text-sm">
          <p>
            Your book is assembled, checked, rendered, checked again, and stored privately. Only
            you can download it — the link is not public and is never shared.
          </p>
          <p>
            Every export records exactly which version of your manuscript it came from, so you
            will always know whether a file you sent someone is still current.
          </p>
          <p>
            PageTurner produces the file. Uploading it, and whether a retailer accepts it, is
            between you and them — nothing here can promise acceptance.
          </p>
        </CardContent>
      </Card>

      <Button asChild variant="outline">
        <Link href={`${base}/manuscript/preview`}>See a preview first</Link>
      </Button>
    </div>
  );
}
