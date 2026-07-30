import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatWordCount } from "@/lib/manuscript/stats";
import { richTextToPlainText } from "@/lib/manuscript/rich-text";

/**
 * Side-by-side version comparison, with changed paragraphs marked.
 *
 * The diff is paragraph-level rather than word-level, and deliberately so:
 * a word-level diff of prose produces a speckled mess that is harder to
 * read than the two texts side by side. What an author actually wants to
 * know is "which paragraphs did this change", and that is what they get.
 *
 * Both bodies are rendered through the stored subset, which the server
 * sanitized before it ever wrote them.
 */

interface VersionSide {
  version: number;
  title: string;
  content: string;
  wordCount: number;
}

export function VersionCompare({
  left,
  right,
  backHref,
}: {
  left: VersionSide;
  right: VersionSide;
  backHref: string;
}) {
  const leftParagraphs = toParagraphs(left.content);
  const rightParagraphs = toParagraphs(right.content);
  const leftSet = new Set(leftParagraphs);
  const rightSet = new Set(rightParagraphs);

  const wordDelta = right.wordCount - left.wordCount;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">
          Comparing v{left.version} with v{right.version}
          <span className="ml-2 font-normal text-muted-foreground">
            {wordDelta === 0
              ? "same length"
              : `${wordDelta > 0 ? "+" : ""}${formatWordCount(Math.abs(wordDelta))} words`}
          </span>
        </CardTitle>
        <Button asChild size="sm" variant="ghost">
          <Link href={backHref}>Close comparison</Link>
        </Button>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <Side
          label={`v${left.version} — ${left.title}`}
          wordCount={left.wordCount}
          paragraphs={leftParagraphs}
          otherSet={rightSet}
          tone="removed"
        />
        <Side
          label={`v${right.version} — ${right.title}`}
          wordCount={right.wordCount}
          paragraphs={rightParagraphs}
          otherSet={leftSet}
          tone="added"
        />
      </CardContent>
    </Card>
  );
}

function Side({
  label,
  wordCount,
  paragraphs,
  otherSet,
  tone,
}: {
  label: string;
  wordCount: number;
  paragraphs: string[];
  otherSet: Set<string>;
  tone: "added" | "removed";
}) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{label}</p>
      <p className="mb-2 text-xs text-muted-foreground">
        {formatWordCount(wordCount)} words
      </p>
      <div className="space-y-2 rounded border bg-background p-3 text-sm">
        {paragraphs.length === 0 ? (
          <p className="text-muted-foreground">(empty)</p>
        ) : (
          paragraphs.map((paragraph, index) => {
            const changed = !otherSet.has(paragraph);
            return (
              <p
                key={index}
                className={
                  changed
                    ? tone === "added"
                      ? "rounded bg-emerald-50 px-2 py-1 dark:bg-emerald-950"
                      : "rounded bg-rose-50 px-2 py-1 dark:bg-rose-950"
                    : undefined
                }
              >
                {paragraph}
              </p>
            );
          })
        )}
      </div>
    </div>
  );
}

function toParagraphs(html: string): string[] {
  return richTextToPlainText(html)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}
