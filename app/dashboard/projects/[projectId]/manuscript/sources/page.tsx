import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { countSourceUsage, listProjectSources } from "@/lib/db/manuscript";
import { SourceLibrary } from "@/components/manuscript/source-library";

export const metadata: Metadata = {
  title: "Source Library",
};

export default async function SourcesPage({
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

  const sources = await listProjectSources(projectId, userId);
  const usage = await countSourceUsage(
    sources.map((source) => source.id),
    userId,
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <nav className="text-sm">
        <Link
          href={`/dashboard/projects/${projectId}/manuscript`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to the manuscript
        </Link>
      </nav>

      <header>
        <h1 className="text-2xl font-semibold">Source library</h1>
        <p className="text-muted-foreground mt-1">
          Your own material: notes, stories you lived, quotes you gathered, numbers you can
          vouch for. This is what stops a draft sounding like it could be anyone&apos;s book.
        </p>
        <p className="text-muted-foreground mt-2 text-sm">
          Sources are private to this book. Nothing here is shared between your projects, and
          only what you attach to a chapter is ever sent when that chapter is written.
        </p>
      </header>

      <SourceLibrary
        projectId={projectId}
        sources={sources.map((source) => ({
          id: source.id,
          title: source.title,
          sourceType: source.sourceType,
          content: source.content,
          attribution: source.attribution,
          usedInChapters: usage.get(source.id) ?? 0,
        }))}
      />
    </div>
  );
}
