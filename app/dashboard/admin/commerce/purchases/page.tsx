import type { Metadata } from "next";
import Link from "next/link";

import { requireAdminPage } from "@/lib/commerce/admin";
import {
  PURCHASE_STATUS_FILTERS,
  formatDateTime,
  formatMinorAmount,
  listPurchasesAdmin,
  parseFilter,
} from "@/lib/commerce/admin-queries";
import { PurchaseAdminActions } from "@/components/commerce/admin-action-forms";
import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Commerce purchases",
};

export default async function CommercePurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdminPage();
  const { status: rawStatus } = await searchParams;
  const status = parseFilter(rawStatus, PURCHASE_STATUS_FILTERS);
  const purchases = await listPurchasesAdmin(status);

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild>
          <h2 className="text-lg">Purchases</h2>
        </CardTitle>
        <CardDescription>
          One row per provider payment. Status is derived from verified provider events and
          reconciliation only.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <nav aria-label="Filter purchases by status" className="overflow-x-auto">
          <ul className="flex w-max gap-1 text-sm">
            <li>
              <Link
                href="/dashboard/admin/commerce/purchases"
                aria-current={!status ? "true" : undefined}
                className={cn(
                  "block rounded-md px-2.5 py-1",
                  !status ? "bg-accent font-medium" : "text-muted-foreground",
                )}
              >
                All
              </Link>
            </li>
            {PURCHASE_STATUS_FILTERS.map((value) => (
              <li key={value}>
                <Link
                  href={`/dashboard/admin/commerce/purchases?status=${value}`}
                  aria-current={status === value ? "true" : undefined}
                  className={cn(
                    "block rounded-md px-2.5 py-1 whitespace-nowrap",
                    status === value ? "bg-accent font-medium" : "text-muted-foreground",
                  )}
                >
                  {value}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {purchases.length === 0 ? (
          <p className="text-muted-foreground text-sm">No purchases match this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Provider payment id
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Product
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Amount
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Status
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Clerk user id
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Purchased
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Refunded
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Disputed
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((purchase) => (
                  <tr key={purchase.id} className="border-b align-top last:border-0">
                    <td className="py-2 pr-4 font-mono text-xs">
                      {purchase.providerPaymentId}
                    </td>
                    <td className="py-2 pr-4">{purchase.productInternalKey ?? "—"}</td>
                    <td className="py-2 pr-4">
                      {formatMinorAmount(purchase.amountMinor, purchase.currency)}
                    </td>
                    <td className="py-2 pr-4">{purchase.status}</td>
                    <td className="py-2 pr-4 font-mono text-xs">
                      {purchase.clerkUserId ?? "—"}
                    </td>
                    <td className="py-2 pr-4">{formatDateTime(purchase.purchasedAt)}</td>
                    <td className="py-2 pr-4">{formatDateTime(purchase.refundedAt)}</td>
                    <td className="py-2 pr-4">{formatDateTime(purchase.disputedAt)}</td>
                    <td className="py-2">
                      <PurchaseAdminActions
                        purchaseId={purchase.id}
                        isAttached={purchase.clerkUserId !== null}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
