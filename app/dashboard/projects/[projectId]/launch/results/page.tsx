import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { launchMetrics } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LaunchNav } from "@/components/launch/nav";
import { MetricForm } from "@/components/launch/metric-form";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Launch Results" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);

  const metrics = await getDb()
    .select()
    .from(launchMetrics)
    .where(and(eq(launchMetrics.projectId, projectId), eq(launchMetrics.userId, userId)))
    .orderBy(asc(launchMetrics.metricDate));

  const byType = new Map<string, typeof metrics>();
  for (const metric of metrics) {
    const list = byType.get(metric.metricType) ?? [];
    list.push(metric);
    byType.set(metric.metricType, list);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch results</h1>
      <LaunchNav projectId={projectId} current="/results" />

      <Card className="border-amber-300 dark:border-amber-900">
        <CardHeader>
          <CardTitle className="text-base">Your own records, nothing more</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          Every figure here is a manual entry you typed from your own dashboards. Nothing is
          fetched or verified, no attribution or causation is claimed, and no prediction is made
          from these numbers.
        </CardContent>
      </Card>

      {byType.size === 0 ? (
        <p className="text-muted-foreground text-sm">No results recorded yet.</p>
      ) : (
        Array.from(byType.entries()).map(([type, typeMetrics]) => {
          const unit = typeMetrics[0]?.metricUnit ?? "count";
          const sameUnit = typeMetrics.every((metric) => metric.metricUnit === unit);
          const total = typeMetrics.reduce(
            (sum, metric) => sum + Number.parseFloat(metric.metricValue),
            0,
          );
          return (
            <Card key={type}>
              <CardHeader>
                <CardTitle className="text-base">{type.replace(/_/g, " ")}</CardTitle>
                <CardDescription>
                  {typeMetrics.length} entr{typeMetrics.length === 1 ? "y" : "ies"}
                  {sameUnit ? ` · total ${total} ${unit}` : " · mixed units, no total shown"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1 text-sm">
                  {typeMetrics.map((metric) => (
                    <li
                      key={metric.id}
                      className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
                    >
                      <span className="text-muted-foreground">
                        {metric.metricDate.toLocaleDateString()}
                      </span>
                      <span className="font-medium">
                        {metric.metricValue} {metric.metricUnit}
                      </span>
                      <Badge variant="outline">manual entry</Badge>
                      {metric.notes ? (
                        <span className="text-muted-foreground text-xs">{metric.notes}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          );
        })
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Record a result</CardTitle>
        </CardHeader>
        <CardContent>
          <MetricForm projectId={projectId} />
        </CardContent>
      </Card>
    </div>
  );
}
