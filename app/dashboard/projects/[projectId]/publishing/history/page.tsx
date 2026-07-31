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
import { listPublishingEvents } from "@/lib/publishing/publishing-service";

export const metadata: Metadata = { title: "Publishing History" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const events = await listPublishingEvents(projectId, userId);
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Publishing history</h1>
      <PublishingNav projectId={projectId} current="/history" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Everything you recorded, newest first</CardTitle>
          <CardDescription>
            Your own record of the journey. Nothing here is confirmed with Amazon.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nothing recorded yet.</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {events.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
                >
                  <Badge variant="outline">{event.eventType.replace(/_/g, " ")}</Badge>
                  <span className="font-medium">{event.title}</span>
                  <span className="text-muted-foreground ml-auto">
                    {event.eventDate.toLocaleDateString()}
                  </span>
                  {event.description ? (
                    <p className="text-muted-foreground w-full">{event.description}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
