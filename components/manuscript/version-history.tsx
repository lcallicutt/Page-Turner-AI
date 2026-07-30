"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { restoreChapterVersionAction } from "@/lib/actions/manuscript";
import { formatWordCount } from "@/lib/manuscript/stats";

const SOURCE_LABELS: Record<string, string> = {
  generated: "AI draft",
  "section-generated": "Folded from sections",
  "ai-edit": "AI edit applied",
  edited: "Your edit",
  restored: "Restored",
};

interface VersionItem {
  version: number;
  source: string;
  restoredFromVersion: number | null;
  title: string;
  wordCount: number;
  createdAt: string;
}

export function VersionHistory({
  chapterId,
  currentVersion,
  isApproved,
  versions,
}: {
  chapterId: string;
  currentVersion: number;
  isApproved: boolean;
  versions: VersionItem[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busy, setBusy] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<number[]>([]);

  const restore = async (version: number) => {
    setBusy(version);
    setError(null);
    const result = await restoreChapterVersionAction({ chapterId, version });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  const toggleCompare = (version: number) => {
    setSelected((current) => {
      if (current.includes(version)) return current.filter((v) => v !== version);
      // Comparing more than two at once has no meaningful display, so the
      // oldest selection drops off rather than the click being ignored.
      return [...current, version].slice(-2);
    });
  };

  const compare = () => {
    if (selected.length !== 2) return;
    const [a, b] = [...selected].sort((x, y) => x - y);
    const params = new URLSearchParams(searchParams.toString());
    params.set("left", String(a));
    params.set("right", String(b));
    router.push(`?${params.toString()}`);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">
          {versions.length} version{versions.length === 1 ? "" : "s"}
        </CardTitle>
        <Button size="sm" variant="outline" onClick={compare} disabled={selected.length !== 2}>
          Compare selected
        </Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}

        {versions.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No versions yet. One is written every time this chapter changes.
          </p>
        ) : (
          <ul className="space-y-2">
            {versions.map((version) => {
              const isCurrent = version.version === currentVersion;
              return (
                <li
                  key={version.version}
                  className="flex flex-wrap items-center gap-3 rounded-md border p-3"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(version.version)}
                    onChange={() => toggleCompare(version.version)}
                    aria-label={`Select version ${version.version} to compare`}
                    className="h-4 w-4"
                  />
                  <span className="w-12 shrink-0 font-mono text-sm">v{version.version}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{version.title}</p>
                    <p className="text-muted-foreground text-xs">
                      {new Date(version.createdAt).toLocaleString()} ·{" "}
                      {formatWordCount(version.wordCount)} words
                    </p>
                  </div>
                  <Badge variant="outline">
                    {SOURCE_LABELS[version.source] ?? version.source}
                    {version.restoredFromVersion !== null
                      ? ` from v${version.restoredFromVersion}`
                      : ""}
                  </Badge>
                  {isCurrent ? (
                    <Badge>Current</Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isApproved || busy !== null}
                      onClick={() => restore(version.version)}
                      title={
                        isApproved ? "Reopen the chapter before restoring a version" : undefined
                      }
                    >
                      {busy === version.version ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <RotateCcw className="mr-2 h-4 w-4" />
                      )}
                      Restore
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
