import "server-only";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import type { LaunchProfile, Project } from "@/db/schema";
import { findLaunchProfile } from "./launch-service";

/**
 * The guard every launch page runs first: authenticate, resolve the
 * internal user, verify project ownership. A project belonging to
 * someone else 404s identically to a project that does not exist.
 */
export async function loadLaunchPage(projectId: string): Promise<{
  userId: string;
  project: Project;
  profile: LaunchProfile | null;
}> {
  await requireAuth();
  const userId = await getCurrentUserId();
  if (!userId) notFound();
  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();
  const profile = await findLaunchProfile(projectId, userId);
  return { userId, project, profile };
}
