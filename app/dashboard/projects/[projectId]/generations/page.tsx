import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { listProjectGenerations } from "@/lib/db/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Generation History",
};

const KIND_LABELS: Record<string, string> = {
  positioning: "Positioning",
  titles: "Title options",
  outline: "Full outline",
  "outline-chapter": "Chapter regeneration",
  // Phase 4: chapter writing.
  "chapter-draft-generation": "Chapter draft",
  "chapter-section-generation": "Section draft",
  "chapter-introduction-generation": "Chapter introduction",
  "chapter-conclusion-generation": "Chapter conclusion",
  "chapter-transition-generation": "Chapter transition",
  "chapter-summary-generation": "Chapter summary",
  "rewrite-selection": "Rewrite",
  "expand-selection": "Expand",
  "shorten-selection": "Shorten",
  "simplify-selection": "Simplify",
  "strengthen-selection": "Strengthen",
  "tone-adjustment": "Tone adjustment",
  "clarity-improvement": "Clarity",
  "grammar-improvement": "Grammar",
  // Phase 5: manuscript review.
  "manuscript-review": "Manuscript review",
  "chapter-digest": "Chapter digest (for a review)",
  // Phase 6: publishing preparation.
  "book-description-generation": "Book description",
  "book-description-revision": "Description revision",
  "keyword-ideation": "Keyword ideas",
  "category-directions": "Category directions",
  "metadata-review": "Metadata review",
  "readiness-summary": "Publishing readiness summary",
};

const STATUS_VARIANTS: Record<string, "default" | "secondary" | "destructive"> = {
  succeeded: "default",
  pending: "secondary",
  failed: "destructive",
};

export default async function GenerationsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();

  const generations = await listProjectGenerations(projectId, userId);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div>
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/dashboard/projects/${projectId}`}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to project
            </Link>
          </Button>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Generation history</h1>
        <p className="text-muted-foreground max-w-prose">
          Every AI request for{" "}
          <span className="text-foreground font-medium">{project.title}</span>, newest first.
          History stores what ran and when — never the content of your book.
        </p>
      </div>

      {generations.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-muted-foreground">
              No generations yet. Start with{" "}
              <Link
                href={`/dashboard/projects/${projectId}/ai-positioning`}
                className="text-foreground underline underline-offset-4"
              >
                AI Positioning
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {generations.map((generation) => (
            <li
              key={generation.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {KIND_LABELS[generation.kind] ?? generation.kind}
                </span>
                <Badge variant={STATUS_VARIANTS[generation.status] ?? "secondary"}>
                  {generation.status}
                </Badge>
                <span className="text-muted-foreground text-xs">
                  {generation.promptVersion}
                </span>
              </div>
              <div className="text-muted-foreground flex items-center gap-3 text-xs">
                {generation.status === "succeeded" && (
                  <span>
                    {generation.inputTokens.toLocaleString()} in /{" "}
                    {generation.outputTokens.toLocaleString()} out tokens
                  </span>
                )}
                <span>
                  {generation.createdAt.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}{" "}
                  {generation.createdAt.toLocaleTimeString("en-US", {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
