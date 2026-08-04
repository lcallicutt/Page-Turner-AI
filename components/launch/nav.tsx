import Link from "next/link";

/**
 * The launch workspace's section nav. Plain links, server-rendered;
 * the current page is conveyed by aria-current from the caller.
 */
const SECTIONS: [string, string][] = [
  ["", "Overview"],
  ["/readiness", "Readiness"],
  ["/strategy", "Strategy"],
  ["/timeline", "Timeline"],
  ["/calendar", "Calendar"],
  ["/checklist", "Checklist"],
  ["/assets", "Assets"],
  ["/emails", "Emails"],
  ["/social", "Social"],
  ["/cover-reveal", "Cover Reveal"],
  ["/launch-team", "Launch Team"],
  ["/reviews", "Reviews"],
  ["/results", "Results"],
  ["/retrospective", "Retrospective"],
  ["/history", "History"],
];

export function LaunchNav({ projectId, current }: { projectId: string; current: string }) {
  const base = `/dashboard/projects/${projectId}/launch`;
  return (
    <nav aria-label="Launch sections" className="flex flex-wrap gap-1 text-sm">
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
