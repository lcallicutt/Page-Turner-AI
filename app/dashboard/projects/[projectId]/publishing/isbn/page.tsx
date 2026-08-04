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
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { isbnDecisions } from "@/db/schema";
import { IsbnForm } from "@/components/publishing/misc-forms";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { findRequirement } from "@/lib/publishing/requirements/requirement-service";

export const metadata: Metadata = { title: "ISBN Decisions" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const decisions = await getDb()
    .select()
    .from(isbnDecisions)
    .where(and(eq(isbnDecisions.projectId, projectId), eq(isbnDecisions.userId, userId)));
  const reference = await findRequirement("isbn.print");
  const formats = (profile.formats.length > 0 ? profile.formats : ["ebook"]).filter(
    (format): format is "ebook" | "paperback" => format !== "hardcover",
  );
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">ISBN</h1>
      <PublishingNav projectId={projectId} current="/isbn" />
      {reference ? <RequirementNote reference={reference} /> : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">The decision, at a glance</CardTitle>
          <CardDescription>
            No option is universally best — the tradeoffs depend on your imprint plans. Nothing
            here purchases or validates an ISBN.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <caption className="sr-only">Comparison of ISBN options</caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className="py-2 pr-4">
                  Option
                </th>
                <th scope="col" className="py-2 pr-4">
                  You own it
                </th>
                <th scope="col" className="py-2 pr-4">
                  Imprint shown
                </th>
                <th scope="col" className="py-2">
                  Worth knowing
                </th>
              </tr>
            </thead>
            <tbody className="align-top">
              <tr className="border-b">
                <td className="py-2 pr-4">Free platform ISBN</td>
                <td className="py-2 pr-4">No</td>
                <td className="py-2 pr-4">The platform&apos;s</td>
                <td className="py-2">
                  No cost; typically tied to that platform&apos;s edition. Check current terms.
                </td>
              </tr>
              <tr className="border-b">
                <td className="py-2 pr-4">Your own ISBN</td>
                <td className="py-2 pr-4">Yes</td>
                <td className="py-2 pr-4">Your imprint</td>
                <td className="py-2">
                  Costs money via your national agency; usable across retailers. Verify agency
                  rules.
                </td>
              </tr>
              <tr className="border-b">
                <td className="py-2 pr-4">No ISBN</td>
                <td className="py-2 pr-4">—</td>
                <td className="py-2 pr-4">—</td>
                <td className="py-2">
                  Some ebook formats may not require one — confirm at the official source.
                </td>
              </tr>
              <tr>
                <td className="py-2 pr-4">Undecided</td>
                <td className="py-2 pr-4">—</td>
                <td className="py-2 pr-4">—</td>
                <td className="py-2">
                  Fine for now; print formats need a decision before upload.
                </td>
              </tr>
            </tbody>
          </table>
        </CardContent>
      </Card>
      {formats.map((format) => {
        const decision = decisions.find((row) => row.format === format);
        return (
          <IsbnForm
            key={format}
            projectId={projectId}
            format={format}
            initial={
              decision
                ? {
                    isbnOption: decision.isbnOption,
                    isbnValue: decision.isbnValue,
                    provider: decision.provider,
                    ownershipName: decision.ownershipName,
                    decisionNotes: decision.decisionNotes,
                    status: decision.status,
                  }
                : null
            }
          />
        );
      })}
    </div>
  );
}
