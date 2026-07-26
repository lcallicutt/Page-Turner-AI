import Link from "next/link";
import { Clock, Lock } from "lucide-react";

import type { ResourceDefinition } from "@/lib/resources";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

const stateLabels: Record<ResourceDefinition["state"], string> = {
  available: "Available",
  locked: "Locked",
  coming_soon: "Coming Soon",
};

export function ResourceCard({
  resource,
  progress,
  progressLabel,
}: {
  resource: ResourceDefinition;
  /** Completion percentage for resources that track progress. */
  progress?: number;
  progressLabel?: string;
}) {
  const isAvailable = resource.state === "available";

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base">{resource.name}</CardTitle>
          <Badge variant={isAvailable ? "default" : "secondary"}>
            {resource.state === "locked" && <Lock className="size-3" aria-hidden="true" />}
            {resource.state === "coming_soon" && (
              <Clock className="size-3" aria-hidden="true" />
            )}
            {stateLabels[resource.state]}
          </Badge>
        </div>
        <CardDescription>{resource.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="text-muted-foreground flex flex-col gap-1 text-sm">
          <span>
            <span className="text-foreground font-medium">Type:</span> {resource.type}
          </span>
          <span>
            <span className="text-foreground font-medium">Progress:</span>{" "}
            {progressLabel ?? "Not started"}
          </span>
        </div>
        {progress !== undefined && (
          <Progress
            value={progress}
            aria-label={`${resource.name}: ${progress} percent complete`}
          />
        )}
      </CardContent>
      <CardFooter>
        {isAvailable && resource.href ? (
          <Button variant="outline" size="sm" className="w-full" asChild>
            <Link href={resource.href}>{resource.actionLabel ?? "View Resource"}</Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" className="w-full" disabled>
            View Resource
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
