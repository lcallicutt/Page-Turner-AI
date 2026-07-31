import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { manuscriptStyleSheets } from "@/db/schema";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { FindReplacePanel } from "@/components/review/find-replace-panel";
import { StyleSheetForm } from "@/components/review/style-sheet-form";

export const metadata: Metadata = { title: "Edit Manuscript" };

/**
 * Manuscript-wide editing.
 *
 * The two tools here work on the whole book at once, so both are built
 * around confirmation rather than convenience: find-and-replace previews
 * before it writes, and the style sheet records the author's rules rather
 * than inferring them.
 */
export default async function EditManuscriptPage({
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

  const [styleSheet] = await getDb()
    .select()
    .from(manuscriptStyleSheets)
    .where(
      and(
        eq(manuscriptStyleSheets.manuscriptId, manuscript.id),
        eq(manuscriptStyleSheets.userId, userId),
      ),
    )
    .limit(1);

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
        <h1 className="text-2xl font-semibold">Edit across the manuscript</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Changes here touch every chapter you select. Each one is snapshotted first.
        </p>
      </header>

      <FindReplacePanel projectId={projectId} />

      <StyleSheetForm
        projectId={projectId}
        initial={{
          preferredTerms: styleSheet?.preferredTerms ?? [],
          prohibitedTerms: styleSheet?.prohibitedTerms ?? [],
          capitalizationRules: styleSheet?.capitalizationRules ?? [],
          hyphenationRules: styleSheet?.hyphenationRules ?? [],
          acronymRules: styleSheet?.acronymRules ?? [],
          numberStyle: styleSheet?.numberStyle ?? "spell-out-under-ten",
          pointOfView: styleSheet?.pointOfView ?? "second",
          contractionPreference: styleSheet?.contractionPreference ?? "use",
          headingStyle: styleSheet?.headingStyle ?? "title-case",
          customRules: styleSheet?.customRules ?? "",
        }}
      />
    </div>
  );
}
