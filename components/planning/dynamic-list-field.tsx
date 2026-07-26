"use client";

import * as React from "react";
import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DynamicListFieldProps = {
  id: string;
  label: string;
  helper?: string;
  placeholder?: string;
  values: string[];
  onChange: (values: string[]) => void;
  maxItems?: number;
};

/**
 * Repeatable single-line inputs (objections, fears, motivations).
 *
 * Each row has its own label so screen readers announce position, and
 * removing a row moves focus to a sensible neighbour rather than dropping it
 * to the top of the document.
 */
export function DynamicListField({
  id,
  label,
  helper,
  placeholder,
  values,
  onChange,
  maxItems = 10,
}: DynamicListFieldProps) {
  const helperId = helper ? `${id}-helper` : undefined;
  const rows = values.length > 0 ? values : [""];
  const containerRef = React.useRef<HTMLDivElement>(null);

  const update = (index: number, value: string) => {
    const next = [...rows];
    next[index] = value;
    onChange(next);
  };

  const add = () => {
    onChange([...rows, ""]);
    // Focus the newly added input once it renders.
    requestAnimationFrame(() => {
      const inputs = containerRef.current?.querySelectorAll("input");
      inputs?.[inputs.length - 1]?.focus();
    });
  };

  const remove = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length > 0 ? next : [""]);
    requestAnimationFrame(() => {
      const inputs = containerRef.current?.querySelectorAll("input");
      const target = inputs?.[Math.max(0, index - 1)];
      target?.focus();
    });
  };

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 flex flex-wrap items-center gap-2 text-sm leading-none font-medium">
        {label}
        <span className="text-muted-foreground text-xs font-normal">(optional)</span>
      </legend>

      {helper && (
        <p id={helperId} className="text-muted-foreground -mt-1 text-sm">
          {helper}
        </p>
      )}

      <div ref={containerRef} className="flex flex-col gap-2">
        {rows.map((value, index) => (
          <div key={index} className="flex items-center gap-2">
            <Label htmlFor={`${id}-${index}`} className="sr-only">
              {label} {index + 1}
            </Label>
            <Input
              id={`${id}-${index}`}
              value={value}
              placeholder={placeholder}
              aria-describedby={helperId}
              maxLength={300}
              onChange={(event) => update(index, event.target.value)}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => remove(index)}
              disabled={rows.length === 1 && !value}
              aria-label={`Remove ${label} ${index + 1}`}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
      </div>

      {rows.length < maxItems && (
        <Button type="button" variant="outline" size="sm" onClick={add} className="self-start">
          <Plus className="size-4" aria-hidden="true" />
          Add another
        </Button>
      )}
    </fieldset>
  );
}
