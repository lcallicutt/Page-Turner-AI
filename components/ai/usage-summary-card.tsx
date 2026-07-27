import Link from "next/link";

import type { UsageSummary } from "@/lib/ai/usage-service";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

/**
 * Compact usage meter shown on every AI page, so an author always knows
 * where they stand before starting a generation.
 */
export function UsageSummaryCard({ usage }: { usage: UsageSummary }) {
  const percentUsed =
    usage.limit > 0 ? Math.min(Math.round((usage.used / usage.limit) * 100), 100) : 100;

  return (
    <Card>
      <CardContent className="flex flex-col gap-2 py-4">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium">
            {usage.remaining} of {usage.limit} AI generations left this month
          </p>
          <Link
            href="/dashboard/account/usage"
            className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
          >
            View usage
          </Link>
        </div>
        <Progress
          value={percentUsed}
          aria-label={`${usage.used} of ${usage.limit} monthly AI generations used`}
        />
      </CardContent>
    </Card>
  );
}
