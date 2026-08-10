import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { launchContacts, outreachMessages } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LaunchNav } from "@/components/launch/nav";
import { ContactEditor, ContactForm } from "@/components/launch/contact-forms";
import { OutreachEditor } from "@/components/launch/outreach-editor";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Launch Team" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const db = getDb();

  const contacts = await db
    .select()
    .from(launchContacts)
    .where(
      and(eq(launchContacts.launchProfileId, profile.id), eq(launchContacts.userId, userId)),
    )
    .orderBy(asc(launchContacts.createdAt));

  const drafts = await db
    .select()
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.launchProfileId, profile.id),
        eq(outreachMessages.userId, userId),
        eq(outreachMessages.isCurrent, 1),
      ),
    )
    .orderBy(desc(outreachMessages.updatedAt));

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch team and outreach</h1>
      <LaunchNav projectId={projectId} current="/launch-team" />

      <Card className="border-amber-300 dark:border-amber-900">
        <CardHeader>
          <CardTitle className="text-base">The boundaries this page keeps</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          <ul className="list-disc space-y-1 pl-5">
            <li>Personal outreach to people you know or who asked — never bulk messaging.</li>
            <li>Nothing is sent by the product; you copy drafts into your own tools.</li>
            <li>Honest reviews only — no compensation for coverage or positive words.</li>
            <li>No fabricated familiarity: AI drafts mark anything you must personalize.</li>
            <li>Contact details never appear in AI prompts or activity summaries.</li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contacts ({contacts.length})</CardTitle>
          <CardDescription>
            Entered one at a time, by you. The consent field records the honest basis for
            reaching out.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {contacts.length === 0 ? (
            <p className="text-muted-foreground text-sm">No contacts yet.</p>
          ) : (
            <ul className="space-y-3">
              {contacts.map((contact) => (
                <li key={contact.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{contact.name}</span>
                    {contact.organization ? (
                      <span className="text-muted-foreground">{contact.organization}</span>
                    ) : null}
                    <Badge variant="outline">{contact.contactType.replace(/_/g, " ")}</Badge>
                    <Badge variant="secondary">
                      {contact.outreachStatus.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  {contact.relationship ? (
                    <p className="text-muted-foreground mt-1 text-xs">{contact.relationship}</p>
                  ) : null}
                  <div className="mt-2">
                    <ContactEditor
                      projectId={projectId}
                      contact={{
                        id: contact.id,
                        name: contact.name,
                        organization: contact.organization,
                        contactType: contact.contactType,
                        relationship: contact.relationship,
                        outreachStatus: contact.outreachStatus,
                        consentStatus: contact.consentStatus,
                        followUpAt: contact.followUpAt
                          ? contact.followUpAt.toISOString().slice(0, 10)
                          : null,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add a contact</CardTitle>
        </CardHeader>
        <CardContent>
          <ContactForm projectId={projectId} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Outreach drafts</CardTitle>
          <CardDescription>
            Reusable drafts by message type. Saving keeps every earlier version.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {drafts.map((draft) => (
            <div key={draft.id} className="rounded-lg border p-3">
              <p className="mb-2 text-sm font-medium">{draft.messageType.replace(/_/g, " ")}</p>
              <OutreachEditor
                projectId={projectId}
                initial={{
                  messageType: draft.messageType,
                  subject: draft.subject,
                  body: draft.body,
                  versionNumber: draft.versionNumber,
                  createdBy: draft.createdBy,
                }}
              />
            </div>
          ))}
          <div className="rounded-lg border border-dashed p-3">
            <p className="mb-2 text-sm font-medium">New draft</p>
            <OutreachEditor
              projectId={projectId}
              initial={{
                messageType: "launch_team_invite",
                subject: null,
                body: "",
                versionNumber: null,
                createdBy: null,
              }}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
