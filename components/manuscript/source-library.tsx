"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createSourceAction,
  deleteSourceAction,
  updateSourceAction,
} from "@/lib/actions/manuscript";

const SOURCE_TYPES = [
  { value: "note", label: "Note" },
  { value: "story", label: "Story you lived" },
  { value: "quote", label: "Quote" },
  { value: "statistic", label: "Statistic" },
  { value: "interview", label: "Interview" },
  { value: "framework", label: "Framework" },
  { value: "reference", label: "Reference" },
] as const;

interface SourceItem {
  id: string;
  title: string;
  sourceType: string;
  content: string;
  attribution: string | null;
  usedInChapters: number;
}

export function SourceLibrary({
  projectId,
  sources,
}: {
  projectId: string;
  sources: SourceItem[];
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [showForm, setShowForm] = React.useState(sources.length === 0);

  const remove = async (sourceId: string) => {
    setBusy(sourceId);
    setError(null);
    const result = await deleteSourceAction({ sourceId });
    setBusy(null);
    if (!result.ok) setError(result.error);
    else router.refresh();
  };

  return (
    <div className="space-y-4">
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      {sources.length === 0 && !showForm ? (
        <p className="text-muted-foreground text-sm">No sources yet.</p>
      ) : null}

      <ul className="space-y-3">
        {sources.map((source) => (
          <li key={source.id}>
            {editing === source.id ? (
              <SourceForm
                projectId={projectId}
                sourceId={source.id}
                initial={source}
                onDone={() => {
                  setEditing(null);
                  router.refresh();
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="text-base">{source.title}</CardTitle>
                    <CardDescription>
                      {source.attribution ? `${source.attribution} · ` : ""}
                      Used in {source.usedInChapters} chapter
                      {source.usedInChapters === 1 ? "" : "s"}
                    </CardDescription>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="outline">{source.sourceType}</Badge>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(source.id)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => remove(source.id)}
                    >
                      {busy === source.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      <span className="sr-only">Delete {source.title}</span>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground text-sm whitespace-pre-wrap">
                    {source.content.length > 400
                      ? `${source.content.slice(0, 400)}…`
                      : source.content}
                  </p>
                </CardContent>
              </Card>
            )}
          </li>
        ))}
      </ul>

      {showForm ? (
        <SourceForm
          projectId={projectId}
          onDone={() => {
            setShowForm(false);
            router.refresh();
          }}
          onCancel={sources.length > 0 ? () => setShowForm(false) : undefined}
        />
      ) : (
        <Button variant="outline" onClick={() => setShowForm(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Add a source
        </Button>
      )}
    </div>
  );
}

function SourceForm({
  projectId,
  sourceId,
  initial,
  onDone,
  onCancel,
}: {
  projectId: string;
  sourceId?: string;
  initial?: Pick<SourceItem, "title" | "sourceType" | "content" | "attribution">;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [title, setTitle] = React.useState(initial?.title ?? "");
  const [sourceType, setSourceType] = React.useState(initial?.sourceType ?? "note");
  const [content, setContent] = React.useState(initial?.content ?? "");
  const [attribution, setAttribution] = React.useState(initial?.attribution ?? "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const payload = { projectId, title, sourceType, content, attribution };
    const result = sourceId
      ? await updateSourceAction({ ...payload, sourceId })
      : await createSourceAction(payload);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
  };

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {sourceId ? "Edit source" : "Add a source"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="source-title">Title</Label>
              <Input
                id="source-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-type">Kind</Label>
              <Select value={sourceType} onValueChange={setSourceType}>
                <SelectTrigger id="source-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SOURCE_TYPES.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="source-content">The material</Label>
            <p className="text-muted-foreground text-sm">
              Paste it in as it is. It stays private to this book.
            </p>
            <Textarea
              id="source-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              rows={8}
              maxLength={20000}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="source-attribution">Where it came from</Label>
            <p className="text-muted-foreground text-sm">
              Optional. Stored and quoted exactly as you write it — nothing is invented or
              &ldquo;verified&rdquo; for you.
            </p>
            <Input
              id="source-attribution"
              value={attribution}
              onChange={(event) => setAttribution(event.target.value)}
              maxLength={500}
            />
          </div>

          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}

          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {sourceId ? "Save changes" : "Add source"}
            </Button>
            {onCancel ? (
              <Button type="button" variant="ghost" onClick={onCancel}>
                Cancel
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
