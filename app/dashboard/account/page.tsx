import type { Metadata } from "next";
import Link from "next/link";
import { UserProfile } from "@clerk/nextjs";
import { Receipt, Sparkles, TriangleAlert } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { getSessionVerifiedEmails } from "@/lib/actions/commerce";
import { getUserEntitlements, hasEntitlement } from "@/lib/commerce/entitlement-service";
import { listClaimablePurchases } from "@/lib/commerce/identity-service";
import { FOUNDER_ACCESS } from "@/lib/commerce/types";
import { formatDate, getLatestSucceededPurchaseForUser } from "@/lib/commerce/admin-queries";
import { resolveAllowanceBreakdown } from "@/lib/ai/usage-service";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Account",
};

const PROVIDER_LABELS: Record<string, string> = {
  whop: "Whop",
  stripe: "Stripe",
  manual: "Manual",
  promotion: "Promotion",
  admin: "Admin",
};

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ access?: string }>;
}) {
  const { clerkUserId } = await requireAuth();
  const { access } = await searchParams;

  const [founderActive, entitlementRows, verifiedEmails, internalUserId, latestPurchase] =
    await Promise.all([
      hasEntitlement(clerkUserId, FOUNDER_ACCESS),
      getUserEntitlements(clerkUserId),
      getSessionVerifiedEmails(),
      getCurrentUserId(),
      getLatestSucceededPurchaseForUser(clerkUserId),
    ]);
  const [claimable, allowance] = await Promise.all([
    listClaimablePurchases(verifiedEmails),
    internalUserId ? resolveAllowanceBreakdown(internalUserId) : Promise.resolve(null),
  ]);

  const founderRow = entitlementRows.find((row) => row.entitlementKey === FOUNDER_ACCESS);
  const purchaseStatus = founderActive
    ? "Active"
    : claimable.length > 0
      ? "Pending verification"
      : founderRow?.status === "inactive"
        ? "Needs attention"
        : "No purchase on record";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Account</h1>
          <p className="text-muted-foreground mt-1">
            Manage your profile, email, and security settings.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/dashboard/account/usage">
            <Sparkles className="size-4" aria-hidden="true" />
            AI usage
          </Link>
        </Button>
      </div>

      {access === "required" ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/40"
        >
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <div>
            <p className="font-medium">This area requires an active plan.</p>
            <p className="text-muted-foreground mt-1">
              If you already bought the Founder Bundle,{" "}
              <Link
                href="/dashboard/account/purchases"
                className="underline underline-offset-2"
              >
                connect your purchase
              </Link>
              . Otherwise, see{" "}
              <Link href="/pricing" className="underline underline-offset-2">
                pricing
              </Link>{" "}
              for what&apos;s included.
            </p>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Access &amp; billing</h2>
          </CardTitle>
          <CardDescription>
            Your plan, purchase status, and monthly AI allowance.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
              <dt className="font-medium">Access plan</dt>
              <dd>{founderActive ? "Founder" : "Free"}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
              <dt className="font-medium">Purchase status</dt>
              <dd>{purchaseStatus}</dd>
            </div>
            {allowance ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                <dt className="font-medium">AI allowance</dt>
                <dd className="text-right">
                  {allowance.effectiveLimit} generations per month
                  {allowance.baseSource === "entitlement" ? (
                    <span className="text-muted-foreground block text-xs">
                      Included with your plan
                    </span>
                  ) : null}
                  {allowance.extraCredits > 0 ? (
                    <span className="text-muted-foreground block text-xs">
                      +{allowance.extraCredits} extra credits
                    </span>
                  ) : null}
                </dd>
              </div>
            ) : null}
            {latestPurchase ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                <dt className="font-medium">Purchase</dt>
                <dd>
                  {PROVIDER_LABELS[latestPurchase.provider] ?? latestPurchase.provider} ·{" "}
                  {formatDate(latestPurchase.purchasedAt)}
                </dd>
              </div>
            ) : null}
          </dl>
          <div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/account/purchases">
                <Receipt className="size-4" aria-hidden="true" />
                Manage purchases &amp; claims
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <UserProfile
        routing="hash"
        appearance={{
          elements: {
            rootBox: "w-full",
            cardBox: "w-full shadow-none border",
          },
        }}
      />
    </div>
  );
}
