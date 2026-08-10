import type { Metadata } from "next";
import Link from "next/link";

import { requireAdminPage } from "@/lib/commerce/admin";
import {
  EVENT_STATUS_FILTERS,
  formatDateTime,
  listEventsAdmin,
  parseFilter,
} from "@/lib/commerce/admin-queries";
import { RetryEventButton } from "@/components/commerce/retry-event-button";
import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Commerce events",
};

const RETRYABLE = new Set(["failed", "needs_review", "received"]);

export default async function CommerceEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdminPage();
  const { status: rawStatus } = await searchParams;
  const status = parseFilter(rawStatus, EVENT_STATUS_FILTERS);
  const events = await listEventsAdmin(status);

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild>
          <h2 className="text-lg">Webhook events</h2>
        </CardTitle>
        <CardDescription>
          Metadata only — event payloads are never shown here. Retry re-runs a stored event
          through the processors.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <nav aria-label="Filter events by processing status" className="overflow-x-auto">
          <ul className="flex w-max gap-1 text-sm">
            <li>
              <Link
                href="/dashboard/admin/commerce/events"
                aria-current={!status ? "true" : undefined}
                className={cn(
                  "block rounded-md px-2.5 py-1",
                  !status ? "bg-accent font-medium" : "text-muted-foreground",
                )}
              >
                All
              </Link>
            </li>
            {EVENT_STATUS_FILTERS.map((value) => (
              <li key={value}>
                <Link
                  href={`/dashboard/admin/commerce/events?status=${value}`}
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
        {events.length === 0 ? (
          <p className="text-muted-foreground text-sm">No events match this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Provider event id
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Type
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Status
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Attempts
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Received
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Processed
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Last error
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id} className="border-b align-top last:border-0">
                    <td className="py-2 pr-4 font-mono text-xs">{event.providerEventId}</td>
                    <td className="py-2 pr-4">{event.eventType}</td>
                    <td className="py-2 pr-4">{event.processingStatus}</td>
                    <td className="py-2 pr-4">{event.attemptCount}</td>
                    <td className="py-2 pr-4">{formatDateTime(event.receivedAt)}</td>
                    <td className="py-2 pr-4">{formatDateTime(event.processedAt)}</td>
                    <td className="max-w-56 py-2 pr-4">
                      {event.lastErrorCode ? (
                        <>
                          <span className="font-mono text-xs">{event.lastErrorCode}</span>
                          {event.lastErrorMessage ? (
                            <span className="text-muted-foreground block text-xs">
                              {event.lastErrorMessage}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2">
                      {RETRYABLE.has(event.processingStatus) ? (
                        <RetryEventButton
                          eventId={event.id}
                          eventLabel={event.providerEventId}
                        />
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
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
