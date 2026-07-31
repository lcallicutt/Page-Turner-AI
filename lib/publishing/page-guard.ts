import "server-only";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findPublishingProfile } from "./publishing-service";
import type { Project, PublishingProfile } from "@/db/schema";

/**
 * The guard every publishing page runs first: session, ownership, and
 * the profile. Another user's project 404s identically to a missing one.
 */
export async function loadPublishingPage(projectId: string): Promise<{
  userId: string;
  project: Project;
  profile: PublishingProfile | null;
}> {
  await requireAuth();
  const userId = await getCurrentUserId();
  if (!userId) notFound();
  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();
  const profile = await findPublishingProfile(projectId, userId);
  return { userId, project, profile };
}
