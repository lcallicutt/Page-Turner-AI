import type { Metadata } from "next";
import Link from "next/link";

import { requireAdminPage } from "@/lib/commerce/admin";
import {
  ENTITLEMENT_STATUS_FILTERS,
  formatDateTime,
  listEntitlementsAdmin,
  parseFilter,
} from "@/lib/commerce/admin-queries";
import {
  EntitlementAdminActions,
  GrantEntitlementForm,
} from "@/components/commerce/admin-action-forms";
import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Commerce entitlements",
};

const KEY_FILTERS = ["founder_access", "creator_access", "legacy_access"] as const;

function filterHref(status?: string, key?: string): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (key) params.set("key", key);
  const query = params.toString();
  return `/dashboard/admin/commerce/entitlements${query ? `?${query}` : ""}`;
}

export default async function CommerceEntitlementsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; key?: string }>;
}) {
  await requireAdminPage();
  const { status: rawStatus, key: rawKey } = await searchParams;
  const status = parseFilter(rawStatus, ENTITLEMENT_STATUS_FILTERS);
  const entitlementKey = parseFilter(rawKey, KEY_FILTERS);
  const rows = await listEntitlementsAdmin({ status, entitlementKey });

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Grant an entitlement</h2>
          </CardTitle>
          <CardDescription>
            Manual grants are audited with your reason. Revocation never touches user content.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GrantEntitlementForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Entitlements</h2>
          </CardTitle>
          <CardDescription>One row per user and entitlement key.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <nav aria-label="Filter entitlements by status" className="overflow-x-auto">
            <ul className="flex w-max gap-1 text-sm">
              <li>
                <Link
                  href={filterHref(undefined, entitlementKey)}
                  aria-current={!status ? "true" : undefined}
                  className={cn(
                    "block rounded-md px-2.5 py-1",
                    !status ? "bg-accent font-medium" : "text-muted-foreground",
                  )}
                >
                  All statuses
                </Link>
              </li>
              {ENTITLEMENT_STATUS_FILTERS.map((value) => (
                <li key={value}>
                  <Link
                    href={filterHref(value, entitlementKey)}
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
          <nav aria-label="Filter entitlements by key" className="overflow-x-auto">
            <ul className="flex w-max gap-1 text-sm">
              <li>
                <Link
                  href={filterHref(status, undefined)}
                  aria-current={!entitlementKey ? "true" : undefined}
                  className={cn(
                    "block rounded-md px-2.5 py-1",
                    !entitlementKey ? "bg-accent font-medium" : "text-muted-foreground",
                  )}
                >
                  All keys
                </Link>
              </li>
              {KEY_FILTERS.map((value) => (
                <li key={value}>
                  <Link
                    href={filterHref(status, value)}
                    aria-current={entitlementKey === value ? "true" : undefined}
                    className={cn(
                      "block rounded-md px-2.5 py-1 whitespace-nowrap",
                      entitlementKey === value
                        ? "bg-accent font-medium"
                        : "text-muted-foreground",
                    )}
                  >
                    {value}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No entitlements match these filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Clerk user id
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Entitlement
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Status
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Source
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Granted
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Revoked
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Revocation reason
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b align-top last:border-0">
                      <td className="py-2 pr-4 font-mono text-xs">{row.clerkUserId}</td>
                      <td className="py-2 pr-4">{row.entitlementKey}</td>
                      <td className="py-2 pr-4">{row.status}</td>
                      <td className="py-2 pr-4">{row.sourceType}</td>
                      <td className="py-2 pr-4">{formatDateTime(row.grantedAt)}</td>
                      <td className="py-2 pr-4">{formatDateTime(row.revokedAt)}</td>
                      <td className="max-w-56 py-2 pr-4">{row.revocationReason ?? "—"}</td>
                      <td className="py-2">
                        <EntitlementAdminActions
                          clerkUserId={row.clerkUserId}
                          entitlementKey={row.entitlementKey}
                          status={row.status}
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
    </div>
  );
}
