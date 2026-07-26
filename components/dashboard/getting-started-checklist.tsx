import { CheckCircle2, Circle } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/**
 * Onboarding checklist driven by real state rather than hard-coded flags, so
 * it stays honest about what the user has actually done.
 */
export function GettingStartedChecklist({
  hasProject = false,
  planningProgress = 0,
}: {
  hasProject?: boolean;
  planningProgress?: number;
}) {
  const steps = [
    { title: "Create your account", done: true },
    { title: "Explore the dashboard", done: true },
    { title: "Start your first book", done: hasProject },
    { title: "Define your book vision", done: planningProgress > 0 },
    { title: "Complete your book plan", done: planningProgress >= 100 },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Getting Started</CardTitle>
        <CardDescription>A few steps to get the most out of PageTurner AI.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-3">
          {steps.map((step) => (
            <li key={step.title} className="flex items-center gap-3 text-sm">
              {step.done ? (
                <CheckCircle2 className="text-primary size-5 shrink-0" aria-hidden="true" />
              ) : (
                <Circle className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
              )}
              <span className={step.done ? "text-muted-foreground line-through" : ""}>
                {step.title}
              </span>
              <span className="sr-only">{step.done ? "Completed" : "Not completed"}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
