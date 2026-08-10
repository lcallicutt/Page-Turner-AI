import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { launchAssets } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LaunchNav } from "@/components/launch/nav";
import { AssetEditor, AssetForm } from "@/components/launch/asset-forms";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Launch Assets" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const base = `/dashboard/projects/${projectId}`;

  const assets = await getDb()
    .select()
    .from(launchAssets)
    .where(and(eq(launchAssets.launchProfileId, profile.id), eq(launchAssets.userId, userId)))
    .orderBy(asc(launchAssets.createdAt));

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch assets</h1>
      <LaunchNav projectId={projectId} current="/assets" />
      <p className="text-muted-foreground text-sm">
        An asset is a tracking record — a status and a link are enough, no upload required.
        Create the actual files in whatever tool you prefer.
      </p>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reuse what you already made</CardTitle>
          <CardDescription>
            Much of this exists from earlier phases — link it instead of remaking it.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3 text-sm">
          <Link href={`${base}/publishing/description`} className="underline">
            Book description
          </Link>
          <Link href={`${base}/publishing/metadata`} className="underline">
            Metadata & author details
          </Link>
          <Link href="/dashboard/resources/cover-brief" className="underline">
            Cover brief & specs
          </Link>
        </CardContent>
      </Card>

      {assets.length === 0 ? (
        <p className="text-muted-foreground text-sm">No assets tracked yet.</p>
      ) : (
        <ul className="space-y-3">
          {assets.map((asset) => (
            <li key={asset.id}>
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{asset.title}</CardTitle>
                    <Badge variant="outline">{asset.assetType.replace(/_/g, " ")}</Badge>
                    <Badge variant={asset.status === "approved" ? "default" : "secondary"}>
                      {asset.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  {asset.description ? (
                    <CardDescription>{asset.description}</CardDescription>
                  ) : null}
                </CardHeader>
                <CardContent>
                  <AssetEditor
                    projectId={projectId}
                    asset={{
                      id: asset.id,
                      assetType: asset.assetType,
                      title: asset.title,
                      status: asset.status,
                      externalUrl: asset.externalUrl,
                      platform: asset.platform,
                      notes: asset.notes,
                    }}
                  />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add an asset</CardTitle>
        </CardHeader>
        <CardContent>
          <AssetForm projectId={projectId} />
        </CardContent>
      </Card>
    </div>
  );
}
