import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LaunchNav } from "@/components/launch/nav";
import { StrategyForm } from "@/components/launch/strategy-form";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Launch Strategy" };

const toDateInput = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch strategy</h1>
      <LaunchNav projectId={projectId} current="/strategy" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your plan, in your own numbers</CardTitle>
          <CardDescription>
            Goals, channels, dates, and budget are decisions you record — recommendations
            anywhere in this workspace are suggestions, never guarantees of any result.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <StrategyForm
            projectId={projectId}
            initial={{
              launchName: profile.launchName,
              launchType: profile.launchType,
              primaryGoal: profile.primaryGoal,
              secondaryGoals: profile.secondaryGoals,
              selectedChannels: profile.selectedChannels,
              targetLaunchDate: toDateInput(profile.targetLaunchDate),
              launchTimezone: profile.launchTimezone,
              plannedPublicationDate: toDateInput(profile.plannedPublicationDate),
              launchWindowStart: toDateInput(profile.launchWindowStart),
              launchWindowEnd: toDateInput(profile.launchWindowEnd),
              primaryMarketplace: profile.primaryMarketplace,
              primarySalesUrl: profile.primarySalesUrl,
              backupSalesUrl: profile.backupSalesUrl,
              audienceSizeEstimate: profile.audienceSizeEstimate,
              budgetAmount:
                profile.budgetAmount !== null ? Number.parseFloat(profile.budgetAmount) : null,
              budgetCurrency: profile.budgetCurrency,
              strategyNotes: profile.strategyNotes,
              baseUpdatedAt: profile.updatedAt.toISOString(),
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
