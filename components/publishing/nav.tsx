import Link from "next/link";

/**
 * The publishing workspace's section nav. Plain links, server-rendered;
 * the current page is conveyed by aria-current from the caller.
 */
const SECTIONS: [string, string][] = [
  ["", "Overview"],
  ["/readiness", "Readiness"],
  ["/metadata", "Metadata"],
  ["/description", "Description"],
  ["/keywords", "Keywords"],
  ["/categories", "Categories"],
  ["/pricing", "Pricing"],
  ["/isbn", "ISBN"],
  ["/files", "Files"],
  ["/kdp-checklist", "KDP checklist"],
  ["/proof", "Proof"],
  ["/live-listing", "Live listing"],
  ["/author-central", "Author Central"],
  ["/history", "History"],
];

export function PublishingNav({
  projectId,
  current,
}: {
  projectId: string;
  current: string;
}) {
  const base = `/dashboard/projects/${projectId}/publishing`;
  return (
    <nav aria-label="Publishing sections" className="flex flex-wrap gap-1 text-sm">
      {SECTIONS.map(([path, label]) => (
        <Link
          key={path}
          href={`${base}${path}`}
          aria-current={current === path ? "page" : undefined}
          className={
            current === path
              ? "bg-primary text-primary-foreground rounded-full px-3 py-1"
              : "hover:bg-muted rounded-full border px-3 py-1"
          }
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
