"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { linkSourceAction, unlinkSourceAction } from "@/lib/actions/manuscript";

/**
 * Choose which sources a chapter is written from.
 *
 * Only sources from this project are ever listed — the page's query is
 * scoped by project and owner. Attaching one is a server-side write that
 * re-checks both the chapter and the source belong to the caller and to
 * the same project, so this list is a convenience rather than the guard.
 */

interface SourceOption {
  id: string;
  title: string;
  sourceType: string;
  linked: boolean;
}

export function ChapterSourcePicker({
  chapterId,
  sources,
  emptyHref,
}: {
  chapterId: string;
  sources: SourceOption[];
  emptyHref: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const toggle = async (source: SourceOption) => {
    setBusy(source.id);
    setError(null);
    const result = source.linked
      ? await unlinkSourceAction({ chapterId, sourceId: source.id })
      : await linkSourceAction({ chapterId, sourceId: source.id });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sources for this chapter</CardTitle>
        <CardDescription>
          Only what you attach here is sent when this chapter is drafted. Nothing from your
          other books is ever included.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}

        {sources.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No sources in this project yet.{" "}
            <Link href={emptyHref} className="underline underline-offset-4">
              Add your notes, stories, and data
            </Link>{" "}
            to ground the writing in material only you have.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {sources.map((source) => (
              <li key={source.id}>
                <label className="hover:bg-muted/50 flex cursor-pointer items-center gap-3 rounded-md border p-2.5 transition-colors">
                  <input
                    type="checkbox"
                    checked={source.linked}
                    onChange={() => toggle(source)}
                    disabled={busy !== null}
                    className="h-4 w-4"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{source.title}</span>
                  <Badge variant="outline">{source.sourceType}</Badge>
                  {busy === source.id ? (
                    <Loader2 className="text-muted-foreground h-4 w-4 animate-spin" />
                  ) : null}
                </label>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
