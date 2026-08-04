import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { emailCampaigns, emailMessages } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LaunchNav } from "@/components/launch/nav";
import { EmailMessageEditor } from "@/components/launch/email-message-editor";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Email Campaign" };

export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; campaignId: string }>;
}) {
  const { projectId, campaignId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const db = getDb();

  const [campaign] = await db
    .select()
    .from(emailCampaigns)
    .where(
      and(
        eq(emailCampaigns.id, campaignId),
        eq(emailCampaigns.projectId, projectId),
        eq(emailCampaigns.userId, userId),
      ),
    )
    .limit(1);
  if (!campaign) notFound();

  const messages = await db
    .select()
    .from(emailMessages)
    .where(
      and(eq(emailMessages.emailCampaignId, campaign.id), eq(emailMessages.userId, userId)),
    )
    .orderBy(asc(emailMessages.sequenceNumber), desc(emailMessages.versionNumber));

  const current = messages
    .filter((message) => message.isCurrent === 1)
    .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const priorByKey = new Map<string, typeof messages>();
  for (const message of messages) {
    if (message.isCurrent === 1) continue;
    const list = priorByKey.get(message.messageKey) ?? [];
    list.push(message);
    priorByKey.set(message.messageKey, list);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">{campaign.name}</h1>
      <LaunchNav projectId={projectId} current="/emails" />
      <p className="text-muted-foreground text-sm">
        {campaign.campaignType.replace(/_/g, " ")} · every save creates a new version, and AI
        drafts stay drafts until you approve them. Sending happens in your own email tool.
      </p>

      {current.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <p className="text-muted-foreground text-sm">
              No messages yet. This campaign was created without the seeded sequence — use
              &ldquo;Generate draft with AI&rdquo; from a seeded campaign, or recreate it with
              the seven-email sequence.
            </p>
          </CardContent>
        </Card>
      ) : (
        current.map((message) => (
          <Card key={message.id}>
            <CardHeader>
              <CardTitle className="text-base">
                Email {message.sequenceNumber} of {current.length}
              </CardTitle>
              {message.purpose ? <CardDescription>{message.purpose}</CardDescription> : null}
            </CardHeader>
            <CardContent className="space-y-3">
              <EmailMessageEditor
                projectId={projectId}
                campaignId={campaign.id}
                message={{
                  id: message.id,
                  messageKey: message.messageKey,
                  sequenceNumber: message.sequenceNumber,
                  purpose: message.purpose,
                  subjectLine: message.subjectLine,
                  previewText: message.previewText,
                  bodyPlainText: message.bodyPlainText,
                  bodyHtml: message.bodyHtml,
                  callToActionText: message.callToActionText,
                  callToActionUrl: message.callToActionUrl,
                  scheduledFor: message.scheduledFor
                    ? message.scheduledFor.toISOString().slice(0, 10)
                    : null,
                  status: message.status,
                  versionNumber: message.versionNumber,
                  createdBy: message.createdBy,
                }}
              />
              {(priorByKey.get(message.messageKey) ?? []).length > 0 ? (
                <details className="text-sm">
                  <summary className="text-muted-foreground cursor-pointer text-xs">
                    Earlier versions ({(priorByKey.get(message.messageKey) ?? []).length})
                  </summary>
                  <ul className="text-muted-foreground mt-2 space-y-2">
                    {(priorByKey.get(message.messageKey) ?? []).map((version) => (
                      <li key={version.id} className="rounded-md border p-2">
                        <p className="text-xs font-medium">
                          v{version.versionNumber} · {version.createdBy} ·{" "}
                          {version.createdAt.toLocaleDateString()}
                          {version.subjectLine ? ` · ${version.subjectLine}` : ""}
                        </p>
                        <p className="mt-1 line-clamp-3 text-xs whitespace-pre-wrap">
                          {version.bodyPlainText}
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
