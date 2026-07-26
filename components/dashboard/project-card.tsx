import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ProjectMenu } from "@/components/dashboard/project-menu";
import { getStep } from "@/lib/planning/steps";
import type { PlanningStepKey } from "@/lib/planning/steps";
import { BOOK_TYPES, PROJECT_STATUSES } from "@/lib/validations/project";

export type ProjectCardData = {
  id: string;
  title: string;
  bookType: string;
  status: string;
  currentStage: string;
  progressPercentage: number;
  updatedAt: Date;
  archivedAt: Date | null;
};

function label(options: readonly { value: string; label: string }[], value: string) {
  return options.find((option) => option.value === value)?.label ?? value;
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(date);
}

export function ProjectCard({ project }: { project: ProjectCardData }) {
  const stage = getStep(project.currentStage as PlanningStepKey);
  const isArchived = project.archivedAt !== null;

  return (
    <Card className={isArchived ? "opacity-75" : undefined}>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle asChild>
            <h2 className="text-base">
              <Link
                href={`/dashboard/projects/${project.id}`}
                className="focus-visible:ring-ring rounded-sm underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:outline-none"
              >
                {project.title}
              </Link>
            </h2>
          </CardTitle>
          <ProjectMenu projectId={project.id} title={project.title} isArchived={isArchived} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{label(BOOK_TYPES, project.bookType)}</Badge>
          <Badge variant="outline">{label(PROJECT_STATUSES, project.status)}</Badge>
          {isArchived && <Badge variant="outline">Archived</Badge>}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-muted-foreground">
              Current step: {stage?.title ?? project.currentStage}
            </span>
            <span className="font-medium">{project.progressPercentage}%</span>
          </div>
          <Progress
            value={project.progressPercentage}
            aria-label={`${project.title}: ${project.progressPercentage} percent of the full publishing journey complete`}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-muted-foreground text-sm">
            Updated {formatDate(project.updatedAt)}
          </p>
          <Button size="sm" variant="outline" asChild>
            <Link href={`/dashboard/projects/${project.id}/plan`}>
              Continue
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
