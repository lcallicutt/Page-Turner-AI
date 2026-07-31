import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PublishingNav } from "@/components/publishing/nav";
import { loadPublishingPage } from "@/lib/publishing/page-guard";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { pricingPlans } from "@/db/schema";
import { PricingPanel } from "@/components/publishing/pricing-panel";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { findRequirement } from "@/lib/publishing/requirements/requirement-service";
import { PRICING_DISCLAIMERS } from "@/lib/publishing/pricing";

export const metadata: Metadata = { title: "Pricing Planner" };

export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const plans = await getDb()
    .select()
    .from(pricingPlans)
    .where(and(eq(pricingPlans.projectId, projectId), eq(pricingPlans.userId, userId)))
    .orderBy(desc(pricingPlans.createdAt));
  const reference = await findRequirement("pricing.ebook-royalty");
  const printReference = await findRequirement("pricing.print-cost");
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Pricing</h1>
      <PublishingNav projectId={projectId} current="/pricing" />
      {reference ? <RequirementNote reference={reference} /> : null}
      {printReference && profile.formats.includes("paperback") ? (
        <RequirementNote reference={printReference} />
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Scenarios</CardTitle>
          <CardDescription>
            Estimates from numbers you enter — never a royalty promise, never financial
            advice.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PricingPanel
            projectId={projectId}
            disclaimers={PRICING_DISCLAIMERS}
            plans={plans.map((plan) => ({
              id: plan.id,
              planName: plan.planName,
              format: plan.format,
              currency: plan.currency,
              listPrice: plan.listPrice,
              estimatedRoyaltyRate: plan.estimatedRoyaltyRate,
              estimatedDeliveryCost: plan.estimatedDeliveryCost,
              estimatedPrintCost: plan.estimatedPrintCost,
              estimatedRoyaltyAmount: plan.estimatedRoyaltyAmount,
              status: plan.status,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
