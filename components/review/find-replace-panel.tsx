"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { applyReplacementAction, previewReplacementAction } from "@/lib/actions/review";

interface OccurrenceContext {
  before: string;
  match: string;
  after: string;
}

interface ChapterMatches {
  chapterId: string;
  chapterNumber: number;
  title: string;
  count: number;
  samples: OccurrenceContext[];
  isApproved: boolean;
}

interface MatterMatches {
  itemId: string;
  matter: "front" | "back";
  title: string;
  count: number;
  samples: OccurrenceContext[];
}

interface ReplacementPreview {
  totalOccurrences: number;
  chapters: ChapterMatches[];
  matter: MatterMatches[];
  problem: string | null;
}

/**
 * Manuscript-wide find and replace.
 *
 * The interaction is preview-then-confirm, and it cannot be short-circuited:
 * the apply button is only enabled once a preview exists, and it sends back
 * the exact chapter ids and occurrence count the author was shown. A chapter
 * that gains a match between the two steps is therefore not swept in.
 *
 * Plain text only — no regex. An author typing `.` meaning a full stop and
 * matching every character in their book is not a risk worth taking.
 */
export function FindReplacePanel({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [replacement, setReplacement] = React.useState("");
  const [caseSensitive, setCaseSensitive] = React.useState(false);
  const [wholeWord, setWholeWord] = React.useState(true);
  const [includeFrontMatter, setIncludeFrontMatter] = React.useState(false);
  const [includeBackMatter, setIncludeBackMatter] = React.useState(false);

  const [preview, setPreview] = React.useState<ReplacementPreview | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [selectedMatter, setSelectedMatter] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState<"preview" | "apply" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);

  // Any change to the terms invalidates the preview. Without this, an
  // author could preview "colour", edit the box to "color", and apply a
  // scope that was never shown to them.
  const invalidate = () => {
    setPreview(null);
    setSelected(new Set());
    setSelectedMatter(new Set());
    setDone(null);
  };

  const runPreview = async () => {
    setBusy("preview");
    setError(null);
    setDone(null);
    const result = await previewReplacementAction({
      projectId,
      search,
      replacement,
      caseSensitive,
      wholeWord,
      includeFrontMatter,
      includeBackMatter,
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const data = result.data as ReplacementPreview;
    setPreview(data);
    setSelected(new Set(data.chapters.map((chapter) => chapter.chapterId)));
    setSelectedMatter(new Set(data.matter.map((item) => item.itemId)));
  };

  const apply = async () => {
    if (!preview) return;
    const chapterIds = preview.chapters
      .filter((chapter) => selected.has(chapter.chapterId))
      .map((chapter) => chapter.chapterId);
    const frontMatterItemIds = preview.matter
      .filter((item) => item.matter === "front" && selectedMatter.has(item.itemId))
      .map((item) => item.itemId);
    const backMatterItemIds = preview.matter
      .filter((item) => item.matter === "back" && selectedMatter.has(item.itemId))
      .map((item) => item.itemId);
    const confirmedOccurrences =
      preview.chapters
        .filter((chapter) => selected.has(chapter.chapterId))
        .reduce((total, chapter) => total + chapter.count, 0) +
      preview.matter
        .filter((item) => selectedMatter.has(item.itemId))
        .reduce((total, item) => total + item.count, 0);

    setBusy("apply");
    setError(null);
    const result = await applyReplacementAction({
      projectId,
      search,
      replacement,
      caseSensitive,
      wholeWord,
      chapterIds,
      frontMatterItemIds,
      backMatterItemIds,
      confirmedOccurrences,
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPreview(null);
    setSelected(new Set());
    setSelectedMatter(new Set());
    setDone(
      `Replaced ${result.data.occurrencesReplaced} occurrence${result.data.occurrencesReplaced === 1 ? "" : "s"} across ${result.data.chaptersChanged} chapter${result.data.chaptersChanged === 1 ? "" : "s"}${result.data.matterChanged > 0 ? ` and ${result.data.matterChanged} matter page${result.data.matterChanged === 1 ? "" : "s"}` : ""}.`,
    );
    router.refresh();
  };

  const selectedCount = preview
    ? preview.chapters
        .filter((chapter) => selected.has(chapter.chapterId))
        .reduce((total, chapter) => total + chapter.count, 0) +
      preview.matter
        .filter((item) => selectedMatter.has(item.itemId))
        .reduce((total, item) => total + item.count, 0)
    : 0;
  const touchesApproved = preview
    ? preview.chapters.some((c) => selected.has(c.chapterId) && c.isApproved)
    : false;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Find and replace</CardTitle>
          <CardDescription>
            Searches the words you wrote, not the markup. Nothing changes until you have seen a
            preview and confirmed it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fr-search">Find</Label>
              <Input
                id="fr-search"
                value={search}
                maxLength={200}
                onChange={(event) => {
                  setSearch(event.target.value);
                  invalidate();
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fr-replace">Replace with</Label>
              <Input
                id="fr-replace"
                value={replacement}
                maxLength={200}
                onChange={(event) => {
                  setReplacement(event.target.value);
                  invalidate();
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(event) => {
                  setCaseSensitive(event.target.checked);
                  invalidate();
                }}
              />
              Match case
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={wholeWord}
                onChange={(event) => {
                  setWholeWord(event.target.checked);
                  invalidate();
                }}
              />
              Whole words only
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeFrontMatter}
                onChange={(event) => {
                  setIncludeFrontMatter(event.target.checked);
                  invalidate();
                }}
              />
              Include front matter
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeBackMatter}
                onChange={(event) => {
                  setIncludeBackMatter(event.target.checked);
                  invalidate();
                }}
              />
              Include back matter
            </label>
          </div>

          <p className="text-muted-foreground text-xs">
            Plain text only — no patterns or wildcards. With &ldquo;whole words&rdquo; off, a
            search for <code>book</code> also matches inside <code>bookmark</code>.
          </p>

          <Button onClick={runPreview} disabled={busy !== null || search.trim().length < 2}>
            {busy === "preview" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Search className="mr-2 h-4 w-4" />
            )}
            Preview matches
          </Button>

          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
          {done ? (
            <p aria-live="polite" className="text-sm font-medium">
              {done}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {preview ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {preview.totalOccurrences} match
              {preview.totalOccurrences === 1 ? "" : "es"}
            </CardTitle>
            <CardDescription>
              Untick any chapter you want left alone. Only the ticked chapters are sent.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {preview.problem ? (
              <p role="alert" className="text-destructive text-sm">
                {preview.problem}
              </p>
            ) : null}

            {preview.chapters.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Nothing in your manuscript matches that.
              </p>
            ) : (
              <ul className="space-y-3">
                {preview.chapters.map((chapter) => (
                  <li key={chapter.chapterId} className="rounded-lg border p-3">
                    <label className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selected.has(chapter.chapterId)}
                        onChange={(event) => {
                          const next = new Set(selected);
                          if (event.target.checked) next.add(chapter.chapterId);
                          else next.delete(chapter.chapterId);
                          setSelected(next);
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">
                            {chapter.chapterNumber}. {chapter.title}
                          </span>
                          <Badge variant="secondary">{chapter.count}</Badge>
                          {chapter.isApproved ? (
                            <Badge variant="outline">Approved</Badge>
                          ) : null}
                        </span>
                        <span className="mt-2 block space-y-1">
                          {chapter.samples.map((sample, index) => (
                            <span
                              key={index}
                              className="text-muted-foreground block font-serif text-sm"
                            >
                              …{sample.before}
                              <mark className="bg-amber-200 dark:bg-amber-900">
                                {sample.match}
                              </mark>
                              {sample.after}…
                            </span>
                          ))}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}

            {preview.matter.length > 0 ? (
              <div className="space-y-3">
                <p className="text-sm font-medium">Matter pages</p>
                <ul className="space-y-3">
                  {preview.matter.map((item) => (
                    <li key={item.itemId} className="rounded-lg border p-3">
                      <label className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={selectedMatter.has(item.itemId)}
                          onChange={(event) => {
                            const next = new Set(selectedMatter);
                            if (event.target.checked) next.add(item.itemId);
                            else next.delete(item.itemId);
                            setSelectedMatter(next);
                          }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{item.title}</span>
                            <Badge variant="secondary">{item.count}</Badge>
                            <Badge variant="outline">
                              {item.matter === "front" ? "Front matter" : "Back matter"}
                            </Badge>
                          </span>
                          <span className="mt-2 block space-y-1">
                            {item.samples.map((sample, index) => (
                              <span
                                key={index}
                                className="text-muted-foreground block font-serif text-sm"
                              >
                                …{sample.before}
                                <mark className="bg-amber-200 dark:bg-amber-900">
                                  {sample.match}
                                </mark>
                                {sample.after}…
                              </span>
                            ))}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground text-xs">
                  Matter pages have no version history — this preview is your confirmation.
                </p>
              </div>
            ) : null}

            {touchesApproved ? (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
                Some of these chapters are approved. Changing them returns them to draft,
                because an approval describes text that would no longer exist.
              </p>
            ) : null}

            {selectedCount > 0 ? (
              <p className="text-muted-foreground text-sm">
                Every changed chapter is snapshotted first, so you can restore any of them from
                its version history.
              </p>
            ) : null}

            <Button onClick={apply} disabled={busy !== null || selectedCount === 0}>
              {busy === "apply" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Replace {selectedCount} occurrence{selectedCount === 1 ? "" : "s"}
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
