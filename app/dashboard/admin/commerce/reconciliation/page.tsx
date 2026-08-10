import type { Metadata } from "next";

import { requireAdminPage } from "@/lib/commerce/admin";
import {
  formatDateTime,
  listReconciliationItemsForRun,
  listReconciliationRuns,
} from "@/lib/commerce/admin-queries";
import { RunReconciliationButton } from "@/components/commerce/run-reconciliation-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Commerce reconciliation",
};

export default async function CommerceReconciliationPage() {
  await requireAdminPage();
  const runs = await listReconciliationRuns();
  const latestRun = runs[0] ?? null;
  const latestItems = latestRun ? await listReconciliationItemsForRun(latestRun.id) : [];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Run reconciliation</h2>
          </CardTitle>
          <CardDescription>
            Webhooks are fast notifications; reconciliation is the correctness mechanism. It
            compares recent provider records against local state and repairs drift idempotently.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RunReconciliationButton />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Past runs</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {runs.length === 0 ? (
            <p className="text-muted-foreground text-sm">No reconciliation has run yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Status
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Started
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Completed
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Checked
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Changed
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Errors
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Summary
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id} className="border-b align-top last:border-0">
                      <td className="py-2 pr-4">{run.status}</td>
                      <td className="py-2 pr-4">{formatDateTime(run.startedAt)}</td>
                      <td className="py-2 pr-4">{formatDateTime(run.completedAt)}</td>
                      <td className="py-2 pr-4">{run.recordsChecked}</td>
                      <td className="py-2 pr-4">{run.recordsChanged}</td>
                      <td className="py-2 pr-4">{run.errorsCount}</td>
                      <td className="max-w-72 py-2">{run.summary ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {latestRun ? (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Most recent run — items</h2>
            </CardTitle>
            <CardDescription>
              Started {formatDateTime(latestRun.startedAt)} · {latestRun.status}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {latestItems.length === 0 ? (
              <p className="text-muted-foreground text-sm">No item records for this run.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Resource type
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Provider resource id
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Status
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Action
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        Notes
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {latestItems.map((item) => (
                      <tr key={item.id} className="border-b align-top last:border-0">
                        <td className="py-2 pr-4">{item.resourceType}</td>
                        <td className="py-2 pr-4 font-mono text-xs">
                          {item.providerResourceId}
                        </td>
                        <td className="py-2 pr-4">{item.status}</td>
                        <td className="py-2 pr-4">{item.action}</td>
                        <td className="max-w-72 py-2">{item.notes ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
