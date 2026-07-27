import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { getUsageSummary, listUsagePeriods } from "@/lib/ai/usage-service";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export const metadata: Metadata = {
  title: "AI Usage",
};

function formatPeriod(periodStart: string): string {
  const [year, month] = periodStart.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function UsagePage() {
  await requireAuth();
  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const [usage, history] = await Promise.all([
    getUsageSummary(userId),
    listUsagePeriods(userId),
  ]);

  const percentUsed =
    usage.limit > 0 ? Math.min(Math.round((usage.used / usage.limit) * 100), 100) : 100;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/dashboard/account">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to account
            </Link>
          </Button>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">AI usage</h1>
        <p className="text-muted-foreground max-w-prose">
          Your Founder access includes {usage.limit} AI generations each month — positioning,
          titles, outlines, and chapter regenerations all count as one each. The allowance
          resets on the first of the month.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">{formatPeriod(usage.periodStart)}</h2>
          </CardTitle>
          <CardDescription>
            {usage.used} used · {usage.remaining} remaining
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Progress
            value={percentUsed}
            aria-label={`${usage.used} of ${usage.limit} monthly AI generations used`}
          />
        </CardContent>
      </Card>

      {history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Past months</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2">
              {history.map((period) => (
                <li
                  key={period.periodStart}
                  className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
                >
                  <span className="font-medium">{formatPeriod(period.periodStart)}</span>
                  <span className="text-muted-foreground">
                    {period.requestCount} of {period.limitAtPeriodStart} used
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
