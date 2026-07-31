import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { listMatter } from "@/lib/manuscript/matter-service";
import {
  DISCLAIMER_TEMPLATES,
  FRONT_MATTER_TEMPLATES,
} from "@/lib/manuscript/matter-templates";
import { MatterEditor } from "@/components/review/matter-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Front Matter" };

/**
 * The pages before chapter one.
 *
 * Templates are drafts with placeholders the author fills in. Nothing is
 * prefilled from the account: the name on a title page is a decision (pen
 * name, business name, real name), not a lookup.
 */
export default async function FrontMatterPage({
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

  const items = await listMatter(manuscript.id, userId, "front");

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
        <h1 className="text-2xl font-semibold">Front matter</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          The pages before chapter one. A title page and a copyright page are what most
          published books have.
        </p>
      </header>

      <Card className="border-amber-300 dark:border-amber-900">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">About the legal-sounding pages</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-2 text-sm">
          <p>
            The copyright and disclaimer templates are generic starting points, not legal
            advice, and PageTurner does not register anything on your behalf. Copyright exists
            in what you write from the moment you write it; a copyright page states your claim
            rather than creating it.
          </p>
          <p>
            Read every line before you publish it, and take professional advice if your
            book&apos;s subject calls for it.
          </p>
        </CardContent>
      </Card>

      <MatterEditor
        projectId={projectId}
        matter="front"
        items={items.map((item) => ({
          id: item.id,
          itemType: item.itemType,
          title: item.title,
          content: item.content,
          sortOrder: item.sortOrder,
          isEnabled: item.isEnabled,
          includeInToc: item.includeInToc,
        }))}
        templates={FRONT_MATTER_TEMPLATES.map((template) => ({
          itemType: template.itemType,
          title: template.title,
          guidance: template.guidance,
          legalNotice: template.legalNotice,
        }))}
        disclaimers={DISCLAIMER_TEMPLATES}
      />
    </div>
  );
}
