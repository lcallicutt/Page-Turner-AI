import { CheckCircle2, Circle } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const steps = [
  { title: "Create your account", done: true },
  { title: "Explore the dashboard", done: true },
  { title: "Start your first book", done: false },
  { title: "Visit the Resource Vault", done: false },
  { title: "Complete your book plan", done: false },
];

export function GettingStartedChecklist() {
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
                <CheckCircle2 className="text-primary size-5" aria-hidden="true" />
              ) : (
                <Circle className="text-muted-foreground size-5" aria-hidden="true" />
              )}
              <span className={step.done ? "text-muted-foreground line-through" : ""}>
                {step.title}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
