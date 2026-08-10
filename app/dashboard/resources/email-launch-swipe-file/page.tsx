import type { Metadata } from "next";
import Link from "next/link";
import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { listOwnedProjects } from "@/lib/db/projects";
import { SEVEN_EMAIL_SEQUENCE } from "@/lib/launch/email-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Email Launch Swipe File" };

/**
 * Resource #5: the Email Launch Swipe File. The seven-email sequence as
 * guidance — the editable version seeds into each project's email
 * campaigns, where the author rewrites every message in their own voice.
 */
export default async function EmailSwipeFileResourcePage() {
  await requireAuth();
  const userId = await getCurrentUserId();
  if (!userId) return null;

  const projects = await listOwnedProjects(userId);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <nav className="text-sm">
          <Link
            href="/dashboard/resources"
            className="text-muted-foreground hover:text-foreground"
          >
            ← Back to the Resource Vault
          </Link>
        </nav>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Email Launch Swipe File</h1>
        <p className="text-muted-foreground mt-1">
          Seven launch emails, from first teaser to honest follow-up. These are starting points
          to rewrite in your own voice — every bracketed token is something only you can supply,
          and sending always happens from your own email platform.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Use it in your project</CardTitle>
          <CardDescription>
            Creating an email campaign with &ldquo;Start from the seven-email sequence&rdquo;
            seeds all seven as editable drafts.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {projects.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              You do not have any books yet.{" "}
              <Link href="/dashboard/projects/new" className="underline">
                Start one
              </Link>
              .
            </p>
          ) : (
            projects.map((project) => (
              <div
                key={project.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
              >
                <span className="min-w-0 flex-1 font-medium">{project.title}</span>
                <Badge variant="secondary">{project.progressPercentage}%</Badge>
                <Button asChild size="sm">
                  <Link href={`/dashboard/projects/${project.id}/launch/emails`}>
                    Open email campaigns
                  </Link>
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">The seven-email map</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-3">
            {SEVEN_EMAIL_SEQUENCE.map((template) => (
              <li key={template.messageKey} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">Email {template.sequenceNumber}</Badge>
                  <span className="font-medium">{template.purpose}</span>
                </div>
                <p className="mt-1">
                  <span className="text-muted-foreground">Subject starter:</span> &ldquo;
                  {template.subjectStarter}&rdquo;
                </p>
                <p className="text-muted-foreground mt-1 text-xs whitespace-pre-line">
                  {template.bodyStarter}
                </p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Subject lines and calls to action</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-2 text-sm">
          <p>
            Subject lines: say what the email actually contains. Curiosity works when it is
            honest; all-caps, false urgency, and manufactured scarcity read as spam and erode
            trust. Length guidance (roughly 30–50 characters) is guidance, not a rule.
          </p>
          <p>
            Calls to action: one per email, concrete and plain — &ldquo;Get your copy&rdquo;,
            &ldquo;Read the first chapter&rdquo;. Test every link yourself before your tool
            sends anything.
          </p>
        </CardContent>
      </Card>

      <Card className="border-amber-300 dark:border-amber-900">
        <CardHeader>
          <CardTitle className="text-base">Honesty rules</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          <ul className="list-disc space-y-1 pl-5">
            <li>Email people who chose to hear from you — your list, honestly built.</li>
            <li>No claims you cannot back: no invented praise, sales figures, or scarcity.</li>
            <li>The review request asks for an honest review, unconditionally.</li>
            <li>Nothing sends from this product; you stay in control of your own tool.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
