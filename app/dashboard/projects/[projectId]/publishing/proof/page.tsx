import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PublishingNav } from "@/components/publishing/nav";
import { loadPublishingPage } from "@/lib/publishing/page-guard";
import { Badge } from "@/components/ui/badge";
import { ProofRecorder } from "@/components/publishing/misc-forms";
import { listPublishingEvents } from "@/lib/publishing/publishing-service";

export const metadata: Metadata = { title: "Proof and Preview" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const events = (await listPublishingEvents(projectId, userId)).filter((event) =>
    [
      "preview_reviewed",
      "proof_ordered",
      "proof_received",
      "corrections_required",
      "resubmitted",
      "upload_started",
      "upload_completed",
    ].includes(event.eventType),
  );
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Proof and preview</h1>
      <PublishingNav projectId={projectId} current="/proof" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Record what happened</CardTitle>
          <CardDescription>
            Proofs are ordered inside KDP, by you — this page keeps the record.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProofRecorder projectId={projectId} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nothing recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {events.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
                >
                  <Badge variant="outline">{event.eventType.replace(/_/g, " ")}</Badge>
                  <span className="text-muted-foreground ml-auto">
                    {event.eventDate.toLocaleDateString()}
                  </span>
                  {event.description ? (
                    <p className="text-muted-foreground w-full">{event.description}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
