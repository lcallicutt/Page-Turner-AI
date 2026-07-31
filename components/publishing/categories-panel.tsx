"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveCategoryAction, updateCategoryStatusAction } from "@/lib/actions/publishing";

export interface CategoryView {
  id: string;
  categoryPath: string;
  format: string;
  researchStatus: string;
  selected: boolean;
  sourceUrl: string | null;
  rationale: string | null;
  lastVerifiedAt: string | null;
}

/**
 * Category research. Everything here is a record the author typed —
 * nothing is scraped, and the page states that structures change and
 * must be verified inside KDP at submission time.
 */
export function CategoriesPanel({
  projectId,
  items,
}: {
  projectId: string;
  items: CategoryView[];
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [path, setPath] = React.useState("");
  const [source, setSource] = React.useState("");
  const [directions, setDirections] = React.useState<string[]>([]);

  const act = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setError(null);
    const result = await fn();
    setBusy(null);
    if (!result.ok) setError(result.error ?? "That did not work.");
    else router.refresh();
  };

  const suggest = async () => {
    setBusy("suggest");
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/ai/publishing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "category-directions" }),
      });
      const payload = await response.json();
      if (!payload.ok) setError(payload.error ?? "That did not work.");
      else
        setDirections([
          ...(payload.data.output.thematic_directions ?? []),
          ...(payload.data.output.audience_directions ?? []),
        ]);
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-2 sm:grid-cols-[2fr_2fr_auto]">
        <Input
          aria-label="Category path"
          value={path}
          maxLength={300}
          placeholder="Business & Money > Small Business > Home-Based"
          onChange={(event) => setPath(event.target.value)}
        />
        <Input
          aria-label="Source URL"
          value={source}
          maxLength={500}
          placeholder="https:// source you found it at (optional)"
          onChange={(event) => setSource(event.target.value)}
        />
        <Button
          size="sm"
          disabled={busy !== null || path.trim().length < 3}
          onClick={() =>
            act("add", () =>
              saveCategoryAction({
                projectId,
                marketplace: "amazon.com",
                format: "ebook",
                categoryPath: path.trim(),
                sourceUrl: source.trim() || null,
              }),
            ).then(() => {
              setPath("");
              setSource("");
            })
          }
        >
          <Plus className="mr-2 h-4 w-4" />
          Add
        </Button>
      </div>

      <Button size="sm" variant="outline" disabled={busy !== null} onClick={suggest}>
        {busy === "suggest" ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="mr-2 h-4 w-4" />
        )}
        Suggest directions to research
      </Button>

      {directions.length > 0 ? (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Directions to investigate — verify each inside KDP</p>
          <ul className="mt-1 list-disc pl-5">
            {directions.map((direction, index) => (
              <li key={index}>{direction}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 font-medium">{item.categoryPath}</span>
              <Badge variant="outline">{item.format}</Badge>
              <Badge
                variant={
                  item.selected
                    ? "default"
                    : item.researchStatus === "outdated"
                      ? "destructive"
                      : "secondary"
                }
              >
                {item.selected ? "selected" : item.researchStatus}
              </Badge>
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              {item.lastVerifiedAt
                ? `Verified by you ${new Date(item.lastVerifiedAt).toLocaleDateString()}`
                : "Not verified yet"}
              {item.sourceUrl ? (
                <>
                  {" · "}
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    source
                  </a>
                </>
              ) : null}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() =>
                  act(item.id, () =>
                    updateCategoryStatusAction({
                      itemId: item.id,
                      selected: !item.selected,
                      researchStatus: item.selected ? "shortlisted" : "selected",
                    }),
                  )
                }
              >
                {item.selected ? "Deselect" : "Select"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                onClick={() =>
                  act(`v-${item.id}`, () =>
                    updateCategoryStatusAction({
                      itemId: item.id,
                      markVerified: true,
                      researchStatus: "researched",
                    }),
                  )
                }
              >
                I verified this today
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                onClick={() =>
                  act(`o-${item.id}`, () =>
                    updateCategoryStatusAction({
                      itemId: item.id,
                      researchStatus: "outdated",
                      selected: false,
                    }),
                  )
                }
              >
                Mark outdated
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
