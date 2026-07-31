import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Bot, Ruler } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript, listChapterSummaries } from "@/lib/db/manuscript";
import { countFindings, listFindings } from "@/lib/manuscript/findings-service";
import type { FindingStatus } from "@/lib/manuscript/findings-service";
import { ApplySuggestion } from "@/components/review/apply-suggestion";
import { FindingActions } from "@/components/review/finding-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Manuscript Issues" };

const PAGE_SIZE = 25;

/** Whitelisted so a crafted query string can never widen the filter. */
const STATUS_VIEWS = {
  open: ["open"],
  handled: ["accepted", "edited", "resolved"],
  dismissed: ["dismissed"],
  all: undefined,
} as const satisfies Record<string, readonly FindingStatus[] | undefined>;

type ViewKey = keyof typeof STATUS_VIEWS;

const SEVERITY_FILTERS = ["blocking", "high", "medium", "low", "info"] as const;

function parseView(value: string | undefined): ViewKey {
  return value !== undefined && value in STATUS_VIEWS ? (value as ViewKey) : "open";
}

/**
 * The findings workspace.
 *
 * Findings are advice. The one path from here into the manuscript is the
 * explicit "apply this suggestion" button, which replaces exactly the
 * quoted passage after the server verifies it is still there verbatim —
 * with a version snapshot first. Every other button only records what the
 * author decided.
 */
export default async function FindingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ view?: string; severity?: string; chapter?: string; page?: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;
  const query = await searchParams;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();

  const manuscript = await findManuscript(projectId, userId);
  if (!manuscript) notFound();

  const view = parseView(query.view);
  const severity =
    query.severity && (SEVERITY_FILTERS as readonly string[]).includes(query.severity)
      ? [query.severity]
      : undefined;
  const chapters = await listChapterSummaries(projectId, userId);
  const chapterById = new Map(chapters.map((c) => [c.id, c]));
  // A chapter id from the query string is only honoured if this user's own
  // manuscript actually contains it, so it can never address another book.
  const chapterId = query.chapter && chapterById.has(query.chapter) ? query.chapter : null;

  const pageNumber = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);

  const [findings, counts] = await Promise.all([
    listFindings(manuscript.id, userId, {
      status: STATUS_VIEWS[view] ? [...STATUS_VIEWS[view]!] : undefined,
      severity,
      chapterId,
      limit: PAGE_SIZE + 1,
      offset: (pageNumber - 1) * PAGE_SIZE,
    }),
    countFindings(manuscript.id, userId),
  ]);

  const hasMore = findings.length > PAGE_SIZE;
  const visible = findings.slice(0, PAGE_SIZE);

  const base = `/dashboard/projects/${projectId}`;
  // Changing a filter always returns to page 1 — staying on page 4 of a
  // narrower result set is how a filter appears to show nothing.
  const linkFor = (
    next: Partial<{ view: string; severity: string; chapter: string; page: string }>,
  ) => {
    const sp = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      view,
      severity: severity?.[0],
      chapter: chapterId ?? undefined,
      ...next,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) sp.set(key, value);
    }
    const qs = sp.toString();
    return `${base}/manuscript/findings${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <nav className="text-sm">
        <Link
          href={`${base}/manuscript/review`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to review
        </Link>
      </nav>

      <header>
        <h1 className="text-2xl font-semibold">Issues to look at</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {counts.open} open of {counts.total} found
          {counts.blocking > 0
            ? ` · ${counts.blocking} would show up in the published book`
            : ""}
        </p>
      </header>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Filter</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <FilterRow label="Status">
            {(Object.keys(STATUS_VIEWS) as ViewKey[]).map((key) => (
              <FilterChip key={key} href={linkFor({ view: key })} active={view === key}>
                {key}
              </FilterChip>
            ))}
          </FilterRow>
          <FilterRow label="Severity">
            <FilterChip href={linkFor({ severity: "" })} active={!severity}>
              any
            </FilterChip>
            {SEVERITY_FILTERS.map((level) => (
              <FilterChip
                key={level}
                href={linkFor({ severity: level })}
                active={severity?.[0] === level}
              >
                {level}
              </FilterChip>
            ))}
          </FilterRow>
          <FilterRow label="Chapter">
            <FilterChip href={linkFor({ chapter: "" })} active={!chapterId}>
              all
            </FilterChip>
            {chapters.map((chapter) => (
              <FilterChip
                key={chapter.id}
                href={linkFor({ chapter: chapter.id })}
                active={chapterId === chapter.id}
              >
                {chapter.chapterNumber}
              </FilterChip>
            ))}
          </FilterRow>
        </CardContent>
      </Card>

      {visible.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Nothing here</CardTitle>
            <CardDescription>
              {counts.total === 0
                ? "Run the checks on the review page to see what turns up."
                : "No findings match this filter."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <ul className="space-y-4">
          {visible.map((finding) => {
            const chapter = finding.chapterId ? chapterById.get(finding.chapterId) : undefined;
            return (
              <li key={finding.id}>
                <Card
                  className={
                    finding.severity === "blocking" && finding.status === "open"
                      ? "border-amber-300 dark:border-amber-900"
                      : undefined
                  }
                >
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={finding.severity} />
                      <Badge variant="outline" className="gap-1">
                        {finding.detectionMethod === "ai" ? (
                          <Bot className="h-3 w-3" aria-hidden />
                        ) : (
                          <Ruler className="h-3 w-3" aria-hidden />
                        )}
                        {finding.detectionMethod === "ai" ? "AI review" : "Rule check"}
                      </Badge>
                      {finding.status !== "open" ? (
                        <Badge variant="secondary">{finding.status}</Badge>
                      ) : null}
                      {finding.requiresAuthorJudgment ? (
                        <Badge variant="outline">Your call</Badge>
                      ) : null}
                    </div>
                    <CardTitle className="text-base">{finding.title}</CardTitle>
                    <CardDescription>
                      {finding.locationReference ??
                        (chapter ? `Chapter ${chapter.chapterNumber}` : "Whole manuscript")}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-sm">{finding.description}</p>

                    {finding.originalText ? (
                      <div className="space-y-1">
                        <p className="text-muted-foreground text-xs font-medium">As written</p>
                        {/* Rendered as plain text, never as markup: a finding
                            quotes the manuscript, and the manuscript is data. */}
                        <p className="bg-muted/50 rounded-md p-3 font-serif text-sm whitespace-pre-wrap">
                          {finding.originalText}
                        </p>
                      </div>
                    ) : null}

                    {finding.suggestedText ? (
                      <div className="space-y-1">
                        <p className="text-muted-foreground text-xs font-medium">
                          One way to change it
                        </p>
                        <p className="bg-muted/50 rounded-md p-3 font-serif text-sm whitespace-pre-wrap">
                          {finding.suggestedText}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          Nothing is applied for you — copy what you want into the chapter.
                        </p>
                      </div>
                    ) : null}

                    {finding.detectionMethod === "ai" && finding.confidence !== null ? (
                      <p className="text-muted-foreground text-xs">
                        The model&apos;s own confidence: {finding.confidence}%. It can be wrong;
                        you know the book.
                      </p>
                    ) : null}

                    {finding.status === "open" &&
                    finding.originalText &&
                    finding.suggestedText &&
                    finding.chapterId ? (
                      <ApplySuggestion
                        findingId={finding.id}
                        suggestedText={finding.suggestedText}
                      />
                    ) : null}

                    <FindingActions
                      findingId={finding.id}
                      status={finding.status}
                      chapterHref={chapter ? `${base}/manuscript/chapters/${chapter.id}` : null}
                    />
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {(pageNumber > 1 || hasMore) && (
        <div className="flex items-center justify-between">
          {pageNumber > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={linkFor({ page: String(pageNumber - 1) })}>← Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          {hasMore ? (
            <Button asChild variant="outline" size="sm">
              <Link href={linkFor({ page: String(pageNumber + 1) })}>Next →</Link>
            </Button>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-muted-foreground w-16 shrink-0 text-xs">{label}</span>
      {children}
    </div>
  );
}

function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={
        active
          ? "bg-primary text-primary-foreground rounded-full px-3 py-1 text-xs font-medium"
          : "hover:bg-muted rounded-full border px-3 py-1 text-xs"
      }
    >
      {children}
    </Link>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  if (severity === "blocking") {
    return (
      <Badge variant="destructive" className="gap-1">
        <AlertTriangle className="h-3 w-3" aria-hidden />
        Blocking
      </Badge>
    );
  }
  return <Badge variant="secondary">{severity}</Badge>;
}
