"use client";

import * as React from "react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type FieldProps = {
  id: string;
  label: string;
  /** Short explanation of why the question matters. */
  helper?: string;
  /** Concrete example shown beneath the helper text. */
  example?: string;
  required?: boolean;
  error?: string;
  children: (props: {
    id: string;
    "aria-describedby": string | undefined;
    "aria-invalid": boolean | undefined;
    "aria-required": boolean | undefined;
  }) => React.ReactNode;
};

/**
 * One labelled question. Wires up label/description/error associations so the
 * control is fully described to assistive technology, and marks required
 * fields with a word as well as an asterisk.
 */
export function Field({ id, label, helper, example, required, error, children }: FieldProps) {
  const helperId = helper || example ? `${id}-helper` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helperId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="flex-wrap">
        {label}
        {required ? (
          <span className="text-muted-foreground text-xs font-normal">(required)</span>
        ) : (
          <span className="text-muted-foreground text-xs font-normal">(optional)</span>
        )}
      </Label>

      {(helper || example) && (
        <div id={helperId} className="text-muted-foreground text-sm">
          {helper && <p>{helper}</p>}
          {example && <p className="mt-1 italic">{example}</p>}
        </div>
      )}

      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : undefined,
        "aria-required": required || undefined,
      })}

      {error && (
        <p id={errorId} className="text-destructive text-sm font-medium">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Summary of all errors in a step, rendered above the form and focusable so
 * keyboard and screen-reader users hear the problem count immediately.
 */
export function ErrorSummary({ errors }: { errors: Record<string, string> }) {
  const entries = Object.entries(errors);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (entries.length > 0) ref.current?.focus();
  }, [entries.length]);

  if (entries.length === 0) return null;

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      className={cn(
        "border-destructive/50 bg-destructive/5 rounded-md border p-4",
        "focus-visible:ring-ring focus-visible:ring-[3px] focus-visible:outline-none",
      )}
    >
      <p className="text-destructive font-medium">
        {entries.length === 1
          ? "There is 1 answer to fix before continuing:"
          : `There are ${entries.length} answers to fix before continuing:`}
      </p>
      <ul className="text-destructive mt-2 list-inside list-disc text-sm">
        {entries.map(([field, message]) => (
          <li key={field}>
            <a href={`#${field}`} className="underline underline-offset-2">
              {message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
