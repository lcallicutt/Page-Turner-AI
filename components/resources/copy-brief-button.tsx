"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Copy the brief as plain text.
 *
 * Plain text rather than a download: the brief's destination is a message
 * to a designer or a note beside a cover tool, and a file would just be
 * one more thing to open. Falls back to selecting nothing rather than
 * throwing when the clipboard is unavailable — some browsers refuse it
 * outside a secure context.
 */
export function CopyBriefButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  const copy = async () => {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="space-y-1">
      <Button onClick={copy} variant="outline">
        {copied ? (
          <Check className="mr-2 h-4 w-4" aria-hidden />
        ) : (
          <Copy className="mr-2 h-4 w-4" aria-hidden />
        )}
        {copied ? "Copied" : "Copy the brief"}
      </Button>
      <span aria-live="polite" className="sr-only">
        {copied ? "Brief copied to the clipboard" : ""}
      </span>
      {failed ? (
        <p role="alert" className="text-destructive text-xs">
          Your browser would not let us copy. Select the text and copy it manually.
        </p>
      ) : null}
    </div>
  );
}
