import type { Metadata } from "next";
import Link from "next/link";

import { requireAdminPage } from "@/lib/commerce/admin";
import {
  CUSTOMER_MATCH_STATUS_FILTERS,
  formatDateTime,
  listCustomersAdmin,
  parseFilter,
} from "@/lib/commerce/admin-queries";
import { CustomerAdminActions } from "@/components/commerce/admin-action-forms";
import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Commerce customers",
};

export default async function CommerceCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdminPage();
  const { status: rawStatus } = await searchParams;
  const status = parseFilter(rawStatus, CUSTOMER_MATCH_STATUS_FILTERS);
  const customers = await listCustomersAdmin(status);

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild>
          <h2 className="text-lg">Customers</h2>
        </CardTitle>
        <CardDescription>
          Buyer identities from the provider and how they map to local accounts.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <nav aria-label="Filter customers by match status" className="overflow-x-auto">
          <ul className="flex w-max gap-1 text-sm">
            <li>
              <Link
                href="/dashboard/admin/commerce/customers"
                aria-current={!status ? "true" : undefined}
                className={cn(
                  "block rounded-md px-2.5 py-1",
                  !status ? "bg-accent font-medium" : "text-muted-foreground",
                )}
              >
                All
              </Link>
            </li>
            {CUSTOMER_MATCH_STATUS_FILTERS.map((value) => (
              <li key={value}>
                <Link
                  href={`/dashboard/admin/commerce/customers?status=${value}`}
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
        {customers.length === 0 ? (
          <p className="text-muted-foreground text-sm">No customers match this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Provider customer id
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Email (normalized)
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Display name
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Match status
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Match method
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Clerk user id
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Matched at
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id} className="border-b align-top last:border-0">
                    <td className="py-2 pr-4 font-mono text-xs">
                      {customer.providerCustomerId}
                    </td>
                    <td className="py-2 pr-4">{customer.emailNormalized ?? "—"}</td>
                    <td className="py-2 pr-4">{customer.displayName ?? "—"}</td>
                    <td className="py-2 pr-4">{customer.matchStatus}</td>
                    <td className="py-2 pr-4">{customer.matchMethod ?? "—"}</td>
                    <td className="py-2 pr-4 font-mono text-xs">
                      {customer.clerkUserId ?? "—"}
                    </td>
                    <td className="py-2 pr-4">{formatDateTime(customer.matchedAt)}</td>
                    <td className="py-2">
                      <CustomerAdminActions customerId={customer.id} />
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
