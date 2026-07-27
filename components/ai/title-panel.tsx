"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";

import { selectTitleAction } from "@/lib/actions/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface TitleOptionView {
  id: string;
  title: string;
  subtitle: string | null;
  style: string;
  rationale: string | null;
  selected: boolean;
}

const STYLE_LABELS: Record<string, string> = {
  "how-to": "How-to",
  "benefit-driven": "Benefit-driven",
  curiosity: "Curiosity",
  authority: "Authority",
  direct: "Direct",
  provocative: "Provocative",
};

/**
 * Title chooser: pick a generated option or enter a custom title. Both
 * paths go through the same server action, which stamps the selection and
 * copies it onto the project.
 */
export function TitlePanel({
  projectId,
  options,
  selectedTitle,
  selectedSubtitle,
}: {
  projectId: string;
  options: TitleOptionView[];
  selectedTitle: string | null;
  selectedSubtitle: string | null;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [customTitle, setCustomTitle] = React.useState(selectedTitle ?? "");
  const [customSubtitle, setCustomSubtitle] = React.useState(selectedSubtitle ?? "");

  async function selectOption(titleOptionId: string) {
    setPendingId(titleOptionId);
    setError(null);
    try {
      const result = await selectTitleAction({ kind: "option", projectId, titleOptionId });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  async function selectCustom(event: React.FormEvent) {
    event.preventDefault();
    setPendingId("custom");
    setError(null);
    try {
      const result = await selectTitleAction({
        kind: "custom",
        projectId,
        title: customTitle,
        subtitle: customSubtitle,
      });
      if (!result.ok) {
        setError(result.error ?? "Please check the title and try again.");
        return;
      }
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      {options.length > 0 && (
        <ul className="flex flex-col gap-3">
          {options.map((option) => (
            <li key={option.id}>
              <Card className={option.selected ? "border-primary" : undefined}>
                <CardContent className="flex flex-col gap-2 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{option.title}</p>
                      {option.subtitle && (
                        <p className="text-muted-foreground text-sm">{option.subtitle}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">
                        {STYLE_LABELS[option.style] ?? option.style}
                      </Badge>
                      {option.selected && (
                        <Badge>
                          <CheckCircle2 className="size-3" aria-hidden="true" />
                          Selected
                        </Badge>
                      )}
                    </div>
                  </div>
                  {option.rationale && (
                    <p className="text-muted-foreground text-sm">{option.rationale}</p>
                  )}
                  {!option.selected && (
                    <div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => selectOption(option.id)}
                        disabled={pendingId !== null}
                      >
                        {pendingId === option.id && (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        )}
                        Use this title
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Write your own</h2>
          </CardTitle>
          <CardDescription>
            Prefer something of your own? Enter a title and optional subtitle — it becomes the
            book&apos;s chosen title just like a generated option.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={selectCustom} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="custom-title">Title</Label>
              <Input
                id="custom-title"
                value={customTitle}
                onChange={(event) => setCustomTitle(event.target.value)}
                required
                maxLength={200}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="custom-subtitle">Subtitle (optional)</Label>
              <Input
                id="custom-subtitle"
                value={customSubtitle}
                onChange={(event) => setCustomSubtitle(event.target.value)}
                maxLength={300}
              />
            </div>
            <div>
              <Button type="submit" variant="outline" disabled={pendingId !== null}>
                {pendingId === "custom" && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                Use this title
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
