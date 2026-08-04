import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { listOwnedProjects } from "@/lib/db/projects";
import { projectSortSchema } from "@/lib/validations/project";
import { logSafely } from "@/lib/actions/action-result";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProjectCard, type ProjectCardData } from "@/components/dashboard/project-card";
import { ProjectSortSelect } from "@/components/dashboard/project-sort-select";

export const metadata: Metadata = {
  title: "My Books",
};

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; archived?: string }>;
}) {
  await requireAuth();
  const { sort: sortParam, archived } = await searchParams;
  const sort = projectSortSchema.parse(sortParam);
  const includeArchived = archived === "1";

  const userId = await getCurrentUserId();

  let projects: ProjectCardData[] = [];
  let loadFailed = false;

  if (userId) {
    try {
      projects = await listOwnedProjects(userId, { sort, includeArchived });
    } catch (error) {
      logSafely("projects-page", error);
      loadFailed = true;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Books</h1>
          <p className="text-muted-foreground mt-1">
            All of your ebook projects in one place. Each percentage covers the whole journey —
            planning, writing, editing, and export come first; publishing and launch planning
            complete the final stretch to 100%.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/projects/new">
            <Plus className="size-4" aria-hidden="true" />
            Start a New Book
          </Link>
        </Button>
      </div>

      {loadFailed ? (
        <Card>
          <CardContent
            className="flex flex-col items-center gap-3 py-16 text-center"
            role="alert"
          >
            <p className="font-medium">We couldn&apos;t load your books</p>
            <p className="text-muted-foreground text-sm">
              This is usually temporary. Refresh the page to try again.
            </p>
          </CardContent>
        </Card>
      ) : projects.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
            <BookOpen className="text-muted-foreground size-10" aria-hidden="true" />
            <div>
              <p className="font-medium">
                {includeArchived ? "No books yet" : "No active books yet"}
              </p>
              <p className="text-muted-foreground mt-1 text-sm">
                Start your first book and the guided planner will take you through it, one step
                at a time.
              </p>
            </div>
            <Button variant="outline" asChild>
              <Link href="/dashboard/projects/new">Start a New Book</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ProjectSortSelect value={sort} />
            <Button variant="ghost" size="sm" asChild>
              <Link
                href={
                  includeArchived ? "/dashboard/projects" : "/dashboard/projects?archived=1"
                }
              >
                {includeArchived ? "Hide archived" : "Show archived"}
              </Link>
            </Button>
          </div>

          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <li key={project.id}>
                <ProjectCard project={project} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
