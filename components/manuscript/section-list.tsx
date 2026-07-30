"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  composeChapterAction,
  createSectionAction,
  deleteSectionAction,
} from "@/lib/actions/manuscript";
import { formatWordCount } from "@/lib/manuscript/stats";

/**
 * Section-by-section drafting.
 *
 * Generating a section writes to the section, not the chapter body.
 * Folding sections into the chapter is a separate, deliberate action —
 * doing it automatically on every section change would silently discard
 * edits the author made to the assembled chapter.
 */

interface SectionItem {
  id: string;
  title: string;
  summary: string | null;
  wordCount: number;
  status: "planned" | "drafted";
}

export function SectionList({
  chapterId,
  sections,
  disabled,
}: {
  chapterId: string;
  sections: SectionItem[];
  disabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [newTitle, setNewTitle] = React.useState("");

  const draftedCount = sections.filter((s) => s.status === "drafted").length;

  const generate = async (sectionId: string) => {
    setBusy(sectionId);
    setError(null);
    try {
      const response = await fetch(`/api/sections/${sectionId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await response.json()) as
        | { ok: true; data: unknown }
        | { ok: false; error: string };
      if (!payload.ok) setError(payload.error);
      else router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const addSection = async () => {
    if (!newTitle.trim()) return;
    setBusy("add");
    setError(null);
    const result = await createSectionAction({ chapterId, title: newTitle.trim() });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setNewTitle("");
    router.refresh();
  };

  const removeSection = async (sectionId: string) => {
    setBusy(sectionId);
    const result = await deleteSectionAction({ sectionId });
    setBusy(null);
    if (!result.ok) setError(result.error);
    else router.refresh();
  };

  const compose = async () => {
    setBusy("compose");
    setError(null);
    const result = await composeChapterAction({ chapterId });
    setBusy(null);
    if (!result.ok) setError(result.error);
    else router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sections</CardTitle>
        <CardDescription>
          Build the chapter a piece at a time, then fold the sections into the chapter when
          you&apos;re happy with them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {sections.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No sections. Add one if you&apos;d rather write this chapter in pieces.
          </p>
        ) : (
          <ul className="space-y-2">
            {sections.map((section) => (
              <li
                key={section.id}
                className="flex flex-wrap items-center gap-2 rounded-md border p-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{section.title}</p>
                  {section.summary ? (
                    <p className="truncate text-sm text-muted-foreground">{section.summary}</p>
                  ) : null}
                </div>
                <span className="text-sm text-muted-foreground">
                  {formatWordCount(section.wordCount)} words
                </span>
                <Badge variant={section.status === "drafted" ? "secondary" : "outline"}>
                  {section.status === "drafted" ? "Drafted" : "Planned"}
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={disabled || busy !== null}
                  onClick={() => generate(section.id)}
                >
                  {busy === section.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span className="sr-only">Draft this section</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled || busy !== null}
                  onClick={() => removeSection(section.id)}
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="sr-only">Delete {section.title}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          <Input
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            placeholder="New section title"
            maxLength={200}
            disabled={disabled}
            aria-label="New section title"
            className="max-w-xs"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={addSection}
            disabled={disabled || busy !== null || !newTitle.trim()}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add section
          </Button>
          {draftedCount > 0 ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={compose}
              disabled={disabled || busy !== null}
            >
              {busy === "compose" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="mr-2 h-4 w-4" />
              )}
              Fold {draftedCount} section{draftedCount === 1 ? "" : "s"} into the chapter
            </Button>
          ) : null}
        </div>

        {draftedCount > 0 ? (
          <p className="text-xs text-muted-foreground">
            Folding replaces the chapter text. Your current version is saved to history first,
            so you can always get it back.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
