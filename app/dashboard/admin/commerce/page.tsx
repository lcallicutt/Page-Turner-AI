import type { Metadata } from "next";
import Link from "next/link";

import { requireAdminPage } from "@/lib/commerce/admin";
import {
  formatDateTime,
  formatMinorAmount,
  getAdminOverview,
} from "@/lib/commerce/admin-queries";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Commerce overview",
};

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle asChild>
          <p className="text-2xl">{value}</p>
        </CardTitle>
      </CardHeader>
      {hint ? (
        <CardContent className="text-muted-foreground -mt-4 text-xs">{hint}</CardContent>
      ) : null}
    </Card>
  );
}

export default async function CommerceOverviewPage() {
  await requireAdminPage();
  const overview = await getAdminOverview();

  const attentionCount =
    overview.attention.failedEvents.length +
    overview.attention.needsReviewCustomers.length +
    overview.attention.partiallyRefundedPurchases.length;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Founder purchases (paid)" value={String(overview.founderPurchases)} />
        <StatCard
          label="Customers matched / unmatched"
          value={`${overview.matchedCustomers} / ${overview.unmatchedCustomers}`}
        />
        <StatCard
          label="Active Founder entitlements"
          value={String(overview.activeFounderEntitlements)}
        />
        <StatCard
          label="Revoked or suspended"
          value={String(overview.revokedOrSuspendedEntitlements)}
          hint="Entitlements no longer active"
        />
        <StatCard
          label="Refunds"
          value={String(overview.refundedPurchases + overview.partiallyRefundedPurchases)}
          hint={`${overview.refundedPurchases} full · ${overview.partiallyRefundedPurchases} partial`}
        />
        <StatCard label="Disputes" value={String(overview.disputedPurchases)} />
        <StatCard label="Failed events" value={String(overview.failedEvents)} />
        <StatCard
          label="Last reconciliation"
          value={overview.lastReconciliationRun?.status ?? "never run"}
          hint={
            overview.lastReconciliationRun
              ? `Finished ${formatDateTime(overview.lastReconciliationRun.completedAt)}`
              : undefined
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Attention needed</h2>
          </CardTitle>
          <CardDescription>
            Failed events, customers awaiting review, and partial refunds.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {attentionCount === 0 ? (
            <p className="text-muted-foreground text-sm">Nothing needs attention right now.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {overview.attention.failedEvents.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                >
                  <span>
                    <span className="font-medium">Failed event</span> · {event.eventType} ·{" "}
                    {event.providerEventId}
                    {event.lastErrorCode ? ` · ${event.lastErrorCode}` : ""}
                  </span>
                  <Link
                    href="/dashboard/admin/commerce/events?status=failed"
                    className="underline underline-offset-2"
                  >
                    Review
                  </Link>
                </li>
              ))}
              {overview.attention.needsReviewCustomers.map((customer) => (
                <li
                  key={customer.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                >
                  <span>
                    <span className="font-medium">Customer needs review</span> ·{" "}
                    {customer.emailNormalized ?? customer.providerCustomerId}
                  </span>
                  <Link
                    href="/dashboard/admin/commerce/customers?status=needs_review"
                    className="underline underline-offset-2"
                  >
                    Review
                  </Link>
                </li>
              ))}
              {overview.attention.partiallyRefundedPurchases.map((purchase) => (
                <li
                  key={purchase.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                >
                  <span>
                    <span className="font-medium">Partial refund</span> ·{" "}
                    {purchase.providerPaymentId} ·{" "}
                    {formatMinorAmount(purchase.amountMinor, purchase.currency)}
                  </span>
                  <Link
                    href="/dashboard/admin/commerce/purchases?status=partially_refunded"
                    className="underline underline-offset-2"
                  >
                    Review
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
