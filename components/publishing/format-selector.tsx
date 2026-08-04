"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { selectFormatsAction } from "@/lib/actions/publishing";

type Format = "ebook" | "paperback" | "hardcover";

/**
 * Which editions the author is preparing. Hardcover is shown as future
 * support: it can be stored, but no workflow claims to cover it yet.
 */
export function FormatSelector({
  projectId,
  initial,
}: {
  projectId: string;
  initial: Format[];
}) {
  const router = useRouter();
  const [formats, setFormats] = React.useState<Set<Format>>(new Set(initial));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const toggle = (format: Format) => {
    const next = new Set(formats);
    if (next.has(format)) next.delete(format);
    else next.add(format);
    setFormats(next);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await selectFormatsAction({
      projectId,
      formats: Array.from(formats),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={formats.has("ebook")}
            onChange={() => toggle("ebook")}
          />
          Ebook
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={formats.has("paperback")}
            onChange={() => toggle("paperback")}
          />
          Paperback
        </label>
        <label className="text-muted-foreground flex items-center gap-2">
          <input
            type="checkbox"
            checked={formats.has("hardcover")}
            onChange={() => toggle("hardcover")}
          />
          Hardcover (future support — recorded, but the workflow does not cover it yet)
        </label>
      </div>
      <Button size="sm" onClick={save} disabled={busy || formats.size === 0}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Save formats
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
