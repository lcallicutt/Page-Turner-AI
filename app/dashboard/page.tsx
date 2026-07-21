import Link from "next/link";
import { currentUser } from "@clerk/nextjs/server";
import { ArrowRight, BookOpen, Crown, Library, Plus } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getDashboardSummary } from "@/lib/db/queries";
import { resources } from "@/lib/resources";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { GettingStartedChecklist } from "@/components/dashboard/getting-started-checklist";

export default async function DashboardOverviewPage() {
  const { clerkUserId } = await requireAuth();
  const user = await currentUser();
  const summary = await getDashboardSummary(clerkUserId);

  const firstName = user?.firstName ?? "there";
  const projectCount = summary?.projectCount ?? 0;
  const resourcesCompleted = summary?.resourcesCompleted ?? 0;
  const vaultProgress = Math.round((resourcesCompleted / resources.length) * 100);
  const isFounder = summary?.access?.founderStatus ?? false;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Welcome back, {firstName}!</h1>
          <p className="text-muted-foreground mt-1">
            Here&apos;s where your books and launch resources stand.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/projects/new">
            <Plus className="size-4" aria-hidden="true" />
            Start a New Book
          </Link>
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <BookOpen className="text-primary size-5" aria-hidden="true" />
            <CardTitle className="mt-2">My Books</CardTitle>
            <CardDescription>
              {projectCount === 0
                ? "You haven't started a book yet."
                : `${projectCount} book${projectCount === 1 ? "" : "s"} in progress.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/projects">
                View books
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <Library className="text-primary size-5" aria-hidden="true" />
            <CardTitle className="mt-2">Resource Vault</CardTitle>
            <CardDescription>
              {resourcesCompleted} of {resources.length} resources completed
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Progress value={vaultProgress} aria-label="Resource Vault progress" />
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/resources">
                Open the vault
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <Crown className="text-primary size-5" aria-hidden="true" />
            <CardTitle className="mt-2">Founder Access</CardTitle>
            <CardDescription>
              {isFounder
                ? "You have lifetime Founder Bundle access."
                : "Founder Bundle access is coming soon."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Badge variant={isFounder ? "default" : "secondary"}>
              {isFounder ? "Founder" : "Free account"}
            </Badge>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <GettingStartedChecklist />
        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Your latest work will appear here.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">
              No activity yet. Start a new book to see your progress here.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
