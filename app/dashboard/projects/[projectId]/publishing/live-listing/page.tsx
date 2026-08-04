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
import { listingVerifications } from "@/db/schema";
import { ListingVerificationForm, ProfileDatesForm } from "@/components/publishing/misc-forms";

export const metadata: Metadata = { title: "Live Listing" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const [listing] = await getDb()
    .select()
    .from(listingVerifications)
    .where(
      and(
        eq(listingVerifications.projectId, projectId),
        eq(listingVerifications.userId, userId),
      ),
    )
    .limit(1);
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Live listing</h1>
      <PublishingNav projectId={projectId} current="/live-listing" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Dates, URL, and status</CardTitle>
        </CardHeader>
        <CardContent>
          <ProfileDatesForm
            projectId={projectId}
            initial={{
              plannedPublishDate:
                profile.plannedPublishDate?.toISOString().slice(0, 10) ?? null,
              actualPublishDate: profile.actualPublishDate?.toISOString().slice(0, 10) ?? null,
              liveListingUrl: profile.liveListingUrl,
              publishingStatus: profile.publishingStatus,
            }}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Verify with your own eyes</CardTitle>
          <CardDescription>
            Nothing is checked automatically — a URL proves nothing about what the page shows.
            Open the listing and confirm each item yourself.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ListingVerificationForm
            projectId={projectId}
            initial={{
              titleVerified: listing?.titleVerified === 1,
              subtitleVerified: listing?.subtitleVerified === 1,
              authorVerified: listing?.authorVerified === 1,
              descriptionVerified: listing?.descriptionVerified === 1,
              coverVerified: listing?.coverVerified === 1,
              priceVerified: listing?.priceVerified === 1,
              formatVerified: listing?.formatVerified === 1,
              categoriesVerified: listing?.categoriesVerified === 1,
              sampleVerified: listing?.sampleVerified === 1,
              listingUrl: listing?.listingUrl ?? profile.liveListingUrl,
              asinOrIdentifier: listing?.asinOrIdentifier ?? null,
              notes: listing?.notes ?? null,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
