"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Loader2, Plus, Trash2 } from "lucide-react";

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
import {
  RichTextEditor,
  type RichTextEditorHandle,
} from "@/components/manuscript/rich-text-editor";
import {
  addMatterAction,
  deleteMatterAction,
  moveMatterAction,
  updateMatterAction,
} from "@/lib/actions/review";

export interface MatterItemView {
  id: string;
  itemType: string;
  title: string;
  content: string;
  sortOrder: number;
  isEnabled: boolean;
  includeInToc: boolean;
}

export interface MatterTemplateView {
  itemType: string;
  title: string;
  guidance: string;
  legalNotice?: string;
}

export interface DisclaimerView {
  key: string;
  label: string;
  content: string;
}

/**
 * The front/back matter builder.
 *
 * One component serves both ends of the book because the difference is a
 * list of templates, not a different interaction. Three decisions worth
 * naming:
 *
 * 1. **Saving is explicit.** Chapters autosave; these pages do not. They
 *    are short, legally-tinged, and edited rarely — an author who opens
 *    the copyright page to read it should be able to close it again
 *    without having silently rewritten anything.
 * 2. **Order has buttons, not just drag.** Move-up and move-down work with
 *    a keyboard, a screen reader, and a touch screen, which drag-and-drop
 *    alone does not.
 * 3. **Legal wording is never generated.** Templates are drafts with
 *    [BRACKETS] the author fills in, and the notice above them says so.
 */
export function MatterEditor({
  projectId,
  matter,
  items,
  templates,
  disclaimers,
}: {
  projectId: string;
  matter: "front" | "back";
  items: MatterItemView[];
  templates: MatterTemplateView[];
  disclaimers?: DisclaimerView[];
}) {
  const router = useRouter();
  const [adding, setAdding] = React.useState<string | null>(null);
  const [addError, setAddError] = React.useState<string | null>(null);

  const present = new Set(items.map((item) => item.itemType));
  const templateByType = new Map(templates.map((t) => [t.itemType, t]));

  const add = async (itemType: string) => {
    setAdding(itemType);
    setAddError(null);
    const result = await addMatterAction({ projectId, matter, itemType });
    setAdding(null);
    if (!result.ok) {
      setAddError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {items.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Nothing added yet</CardTitle>
            <CardDescription>
              Pick a page below to start. Everything is a draft you edit — nothing is filled in
              from your account.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <ul className="space-y-4">
          {items.map((item, index) => (
            <li key={item.id}>
              <MatterItemCard
                item={item}
                matter={matter}
                template={templateByType.get(item.itemType) ?? null}
                disclaimers={item.itemType === "disclaimer" ? disclaimers : undefined}
                isFirst={index === 0}
                isLast={index === items.length - 1}
              />
            </li>
          ))}
        </ul>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add a page</CardTitle>
          <CardDescription>
            Only add what your book actually needs. An empty page still prints.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {templates.map((template) => {
              const already = present.has(template.itemType);
              return (
                <Button
                  key={template.itemType}
                  size="sm"
                  variant="outline"
                  disabled={already || adding !== null}
                  onClick={() => add(template.itemType)}
                  title={already ? "Already in your book" : template.guidance}
                >
                  {adding === template.itemType ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="mr-2 h-4 w-4" />
                  )}
                  {template.title}
                </Button>
              );
            })}
            <Button
              size="sm"
              variant="outline"
              disabled={adding !== null}
              onClick={() => add("custom")}
            >
              <Plus className="mr-2 h-4 w-4" />
              Custom page
            </Button>
          </div>
          {addError ? (
            <p role="alert" className="text-destructive text-sm">
              {addError}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function MatterItemCard({
  item,
  matter,
  template,
  disclaimers,
  isFirst,
  isLast,
}: {
  item: MatterItemView;
  matter: "front" | "back";
  template: MatterTemplateView | null;
  disclaimers?: DisclaimerView[];
  isFirst: boolean;
  isLast: boolean;
}) {
  const router = useRouter();
  const editorRef = React.useRef<RichTextEditorHandle>(null);
  const [title, setTitle] = React.useState(item.title);
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    setError(null);
    const result = await fn();
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "That did not work.");
      return false;
    }
    router.refresh();
    return true;
  };

  const save = async () => {
    const ok = await run(() =>
      updateMatterAction({
        itemId: item.id,
        matter,
        title,
        content: editorRef.current?.getHTML() ?? item.content,
      }),
    );
    if (ok) {
      setDirty(false);
      setSaved(true);
    }
  };

  return (
    <Card className={item.isEnabled ? undefined : "opacity-70"}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{item.title}</CardTitle>
          <div className="flex items-center gap-1">
            {!item.isEnabled ? <Badge variant="outline">Not included</Badge> : null}
            <Button
              size="icon"
              variant="ghost"
              disabled={isFirst || busy}
              aria-label={`Move ${item.title} up`}
              onClick={() =>
                run(() => moveMatterAction({ itemId: item.id, matter, direction: "up" }))
              }
            >
              <ChevronUp className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              disabled={isLast || busy}
              aria-label={`Move ${item.title} down`}
              onClick={() =>
                run(() => moveMatterAction({ itemId: item.id, matter, direction: "down" }))
              }
            >
              <ChevronDown className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              disabled={busy}
              aria-label={`Remove ${item.title}`}
              onClick={() => run(() => deleteMatterAction({ itemId: item.id, matter }))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
        {template?.guidance ? <CardDescription>{template.guidance}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {template?.legalNotice ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
            {template.legalNotice}
          </p>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor={`title-${item.id}`}>Page heading</Label>
          <Input
            id={`title-${item.id}`}
            value={title}
            maxLength={200}
            onChange={(event) => {
              setTitle(event.target.value);
              setDirty(true);
              setSaved(false);
            }}
          />
        </div>

        <div className="space-y-2">
          <Label>Content</Label>
          <RichTextEditor
            ref={editorRef}
            initialHTML={item.content}
            ariaLabel={`${item.title} content`}
            onChange={() => {
              setDirty(true);
              setSaved(false);
            }}
          />
        </div>

        {disclaimers?.length ? (
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">
              Starting points — pick the closest one, then edit it to match your book.
            </p>
            <div className="flex flex-wrap gap-2">
              {disclaimers.map((option) => (
                <Button
                  key={option.key}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    editorRef.current?.setHTML(option.content);
                    setDirty(true);
                    setSaved(false);
                  }}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={save} disabled={busy || !dirty}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save page
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(() =>
                updateMatterAction({
                  itemId: item.id,
                  matter,
                  isEnabled: !item.isEnabled,
                }),
              )
            }
          >
            {item.isEnabled ? "Leave out of the book" : "Include in the book"}
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              run(() =>
                updateMatterAction({
                  itemId: item.id,
                  matter,
                  includeInToc: !item.includeInToc,
                }),
              )
            }
          >
            {item.includeInToc ? "Hide from contents" : "Show in contents"}
          </Button>
          <span aria-live="polite" className="text-muted-foreground text-sm">
            {dirty ? "Unsaved changes" : saved ? "Saved" : ""}
          </span>
        </div>

        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
