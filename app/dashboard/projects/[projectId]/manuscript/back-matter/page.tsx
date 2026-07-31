import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { listMatter } from "@/lib/manuscript/matter-service";
import { BACK_MATTER_TEMPLATES } from "@/lib/manuscript/matter-templates";
import { MatterEditor } from "@/components/review/matter-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Back Matter" };

/**
 * The pages after the last chapter.
 *
 * Two of these carry rules the templates enforce by omission rather than
 * by warning: the author bio suggests no credentials, awards, or client
 * results, and the review request asks for an honest review rather than a
 * good one, because asking for positive reviews breaks retailer policy.
 */
export default async function BackMatterPage({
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

  const items = await listMatter(manuscript.id, userId, "back");

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <nav className="text-sm">
        <Link
          href={`/dashboard/projects/${projectId}/manuscript/review`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to review
        </Link>
      </nav>

      <header>
        <h1 className="text-2xl font-semibold">Back matter</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          What comes after the last chapter — where a reader decides what to do next.
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Two things this will not write for you</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-2 text-sm">
          <p>
            <strong>Your bio.</strong> Credentials, awards, client numbers, and results are
            never suggested or filled in. Write only what is true and yours.
          </p>
          <p>
            <strong>References.</strong> Citations are entered by you. A plausible-looking
            source that does not exist is worse than no source at all.
          </p>
        </CardContent>
      </Card>

      <MatterEditor
        projectId={projectId}
        matter="back"
        items={items.map((item) => ({
          id: item.id,
          itemType: item.itemType,
          title: item.title,
          content: item.content,
          sortOrder: item.sortOrder,
          isEnabled: item.isEnabled,
          includeInToc: item.includeInToc,
        }))}
        templates={BACK_MATTER_TEMPLATES.map((template) => ({
          itemType: template.itemType,
          title: template.title,
          guidance: template.guidance,
          legalNotice: template.legalNotice,
        }))}
      />
    </div>
  );
}
