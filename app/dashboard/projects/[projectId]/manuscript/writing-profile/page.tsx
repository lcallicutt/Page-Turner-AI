import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findWritingProfile } from "@/lib/db/manuscript";
import { WritingProfileForm } from "@/components/manuscript/writing-profile-form";

export const metadata: Metadata = {
  title: "Writing Voice",
};

export default async function WritingProfilePage({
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

  const profile = await findWritingProfile(projectId, userId);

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
        <h1 className="text-2xl font-semibold">Your writing voice</h1>
        <p className="mt-1 text-muted-foreground">
          How your book should sound. Every chapter and every edit is written to match these
          settings, so it&apos;s worth a few minutes now.
        </p>
      </header>

      <WritingProfileForm
        projectId={projectId}
        initial={{
          person: profile?.person ?? "second",
          formality: profile?.formality ?? "conversational",
          humor: profile?.humor ?? "light",
          storytelling: profile?.storytelling ?? "moderate",
          dataUse: profile?.dataUse ?? "light",
          readingLevel: profile?.readingLevel ?? "general",
          useExamples: profile?.useExamples ?? true,
          useAnalogies: profile?.useAnalogies ?? true,
          useActionPrompts: profile?.useActionPrompts ?? true,
          defaultChapterWordTarget: String(profile?.defaultChapterWordTarget ?? 2000),
          styleNotes: profile?.styleNotes ?? "",
          avoidNotes: profile?.avoidNotes ?? "",
        }}
      />
    </div>
  );
}
