import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getSessionVerifiedEmails } from "@/lib/actions/commerce";
import { getUserEntitlements } from "@/lib/commerce/entitlement-service";
import { listClaimablePurchases } from "@/lib/commerce/identity-service";
import { formatDate, formatMinorAmount, listUserPurchases } from "@/lib/commerce/admin-queries";
import { ClaimButton } from "@/components/commerce/claim-button";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Purchases",
};

const PURCHASE_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  succeeded: "Paid",
  failed: "Failed",
  refunded: "Refunded",
  partially_refunded: "Partially refunded — under review",
  disputed: "Disputed — under review",
  reversed: "Reversed",
};

const ENTITLEMENT_STATUS_LABELS: Record<string, string> = {
  active: "Active",
  inactive: "Suspended — under review",
  revoked: "Revoked",
  expired: "Expired",
  pending: "Pending",
};

const ENTITLEMENT_NAMES: Record<string, string> = {
  founder_access: "Founder",
  creator_access: "Creator",
  legacy_access: "Legacy",
};

export default async function PurchasesPage() {
  const { clerkUserId } = await requireAuth();

  const [purchases, verifiedEmails, entitlementRows] = await Promise.all([
    listUserPurchases(clerkUserId),
    getSessionVerifiedEmails(),
    getUserEntitlements(clerkUserId),
  ]);
  const claimable = await listClaimablePurchases(verifiedEmails);

  const nothingAnywhere = purchases.length === 0 && claimable.length === 0;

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
        <h1 className="text-2xl font-bold tracking-tight">Purchases &amp; access</h1>
        <p className="text-muted-foreground max-w-prose">
          Purchases made on Whop connect to your account automatically when the purchase email
          matches a verified email here. Anything waiting can be connected below.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Connected purchases</h2>
          </CardTitle>
          <CardDescription>Purchases already linked to this account.</CardDescription>
        </CardHeader>
        <CardContent>
          {purchases.length === 0 ? (
            <p className="text-muted-foreground text-sm">No purchases are connected yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Product
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Amount
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Status
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Purchased
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((purchase) => (
                    <tr key={purchase.purchaseId} className="border-b last:border-0">
                      <td className="py-2 pr-4 font-medium">{purchase.productName ?? "—"}</td>
                      <td className="py-2 pr-4">
                        {formatMinorAmount(purchase.amountMinor, purchase.currency)}
                      </td>
                      <td className="py-2 pr-4">
                        {PURCHASE_STATUS_LABELS[purchase.status] ?? purchase.status}
                      </td>
                      <td className="py-2">{formatDate(purchase.purchasedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Purchases waiting to be connected</h2>
          </CardTitle>
          <CardDescription>
            Paid purchases whose email matches one of your verified emails.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {claimable.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nothing is waiting to be connected right now.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {claimable.map((purchase) => {
                const label = purchase.productName ?? "Founder Bundle purchase";
                return (
                  <li
                    key={purchase.purchaseId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-3"
                  >
                    <div className="text-sm">
                      <p className="font-medium">{label}</p>
                      <p className="text-muted-foreground">
                        {formatMinorAmount(purchase.amountMinor, purchase.currency)} ·{" "}
                        {formatDate(purchase.purchasedAt)}
                      </p>
                    </div>
                    <ClaimButton purchaseId={purchase.purchaseId} purchaseLabel={label} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Your access</h2>
          </CardTitle>
          <CardDescription>What this account is currently entitled to.</CardDescription>
        </CardHeader>
        <CardContent>
          {entitlementRows.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No plan access is recorded for this account yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {entitlementRows.map((row) => (
                <li
                  key={row.entitlementKey}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                >
                  <span className="font-medium">
                    {ENTITLEMENT_NAMES[row.entitlementKey] ?? row.entitlementKey}
                  </span>
                  <span className="text-muted-foreground">
                    {ENTITLEMENT_STATUS_LABELS[row.status] ?? row.status} · since{" "}
                    {formatDate(row.grantedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {nothingAnywhere ? (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Bought on Whop but nothing shows here?</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p className="text-muted-foreground">
              Purchases made on Whop connect automatically when the purchase email is a verified
              email on this account. If yours is missing:
            </p>
            <ol className="text-muted-foreground mt-2 list-decimal space-y-1 pl-5">
              <li>
                Add and verify the email you used at checkout in{" "}
                <Link href="/dashboard/account" className="underline underline-offset-2">
                  account settings
                </Link>
                .
              </li>
              <li>
                Refresh this page — matching purchases appear above with a Connect button.
              </li>
              <li>
                Still missing? Contact support through the Whop purchase page, with your Whop
                receipt handy.
              </li>
            </ol>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
