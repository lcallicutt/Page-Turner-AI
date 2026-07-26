import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { ProjectSettingsForm } from "@/components/dashboard/project-settings-form";

export const metadata: Metadata = {
  title: "Project Settings",
};

export default async function ProjectSettingsPage({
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

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Project settings</h1>
        <p className="text-muted-foreground mt-1">{project.title}</p>
      </div>

      <ProjectSettingsForm
        projectId={project.id}
        initialTitle={project.title}
        initialDescription={project.internalDescription ?? ""}
        initialBookType={project.bookType}
        isArchived={project.archivedAt !== null}
      />
    </div>
  );
}
