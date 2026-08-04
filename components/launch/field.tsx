"use client";

import * as React from "react";
import { Label } from "@/components/ui/label";

/** Labelled form field — the same pattern the publishing forms use. */
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<{ id?: string }>, { id })
        : children}
    </div>
  );
}

/** The native select styling shared across launch forms. */
export const selectClass =
  "border-input bg-background h-9 w-full rounded-md border px-2 text-sm";
