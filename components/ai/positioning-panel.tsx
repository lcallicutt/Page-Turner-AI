"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";

import { acceptPositioningAction } from "@/lib/actions/ai";
import type { PositioningOutput } from "@/lib/ai/schemas/positioning";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

export interface PositioningRecommendationView {
  id: string;
  content: PositioningOutput;
  accepted: boolean;
  createdAtLabel: string;
}

/**
 * Recommendation list with accept controls. Accepting is a decision, not a
 * generation — it goes through a server action that re-checks ownership.
 */
export function PositioningPanel({
  projectId,
  recommendations,
}: {
  projectId: string;
  recommendations: PositioningRecommendationView[];
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleAccept(recommendationId: string) {
    setPendingId(recommendationId);
    setError(null);
    try {
      const result = await acceptPositioningAction({ projectId, recommendationId });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  if (recommendations.length === 0) return null;

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {recommendations.map((recommendation, index) => {
        const { content } = recommendation;
        return (
          <Card key={recommendation.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle asChild>
                  <h2 className="text-lg">Recommendation {recommendations.length - index}</h2>
                </CardTitle>
                <div className="flex items-center gap-2">
                  {recommendation.accepted && (
                    <Badge>
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                      Accepted
                    </Badge>
                  )}
                  <span className="text-muted-foreground text-xs">
                    {recommendation.createdAtLabel}
                  </span>
                </div>
              </div>
              <CardDescription>{content.positioningStatement}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              <div>
                <h3 className="font-medium">Refined angle</h3>
                <p className="text-muted-foreground mt-1">{content.refinedAngle}</p>
              </div>
              <div>
                <h3 className="font-medium">Market gap</h3>
                <p className="text-muted-foreground mt-1">{content.marketGap}</p>
              </div>
              <div>
                <h3 className="font-medium">Audience insight</h3>
                <p className="text-muted-foreground mt-1">{content.audienceInsight}</p>
              </div>
              <div>
                <h3 className="font-medium">Unique selling points</h3>
                <ul className="text-muted-foreground mt-1 list-disc pl-5">
                  {content.uniqueSellingPoints.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-medium">Suggested promise</h3>
                <p className="text-muted-foreground mt-1">{content.suggestedPromise}</p>
              </div>
              {content.risksToAvoid.length > 0 && (
                <div>
                  <h3 className="font-medium">Positioning risks to avoid</h3>
                  <ul className="text-muted-foreground mt-1 list-disc pl-5">
                    {content.risksToAvoid.map((risk) => (
                      <li key={risk}>{risk}</li>
                    ))}
                  </ul>
                </div>
              )}
              {!recommendation.accepted && (
                <>
                  <Separator />
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleAccept(recommendation.id)}
                      disabled={pendingId !== null}
                    >
                      {pendingId === recommendation.id && (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      )}
                      Accept this positioning
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
