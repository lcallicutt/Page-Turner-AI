import { ExternalLink } from "lucide-react";
import type { PublishingRequirementReference } from "@/db/schema";

/**
 * One requirement reference, shown wherever a KDP rule is mentioned:
 * the summary, the official source, the last-verified date, and an
 * explicit warning when it has not been verified — old values are never
 * presented as current.
 */
export function RequirementNote({
  reference,
}: {
  reference: PublishingRequirementReference;
}) {
  const unverified =
    reference.verificationStatus !== "verified" || !reference.lastVerifiedAt;
  return (
    <div className="rounded-md border p-3 text-sm">
      <p className="font-medium">{reference.title}</p>
      <p className="text-muted-foreground mt-1">{reference.summary}</p>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <a
          href={reference.officialSourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 underline"
        >
          Official source
          <ExternalLink className="h-3 w-3" aria-hidden />
          <span className="sr-only">(opens Amazon&apos;s site in a new tab)</span>
        </a>
        <span className="text-muted-foreground">
          {reference.lastVerifiedAt
            ? `Last verified ${reference.lastVerifiedAt.toLocaleDateString()}`
            : "Not yet verified"}
        </span>
        {unverified ? (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Confirm the current requirement at the source before publishing
          </span>
        ) : null}
      </p>
    </div>
  );
}
