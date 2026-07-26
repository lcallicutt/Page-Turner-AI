"use client";

import * as React from "react";

export type SaveStatus = "idle" | "unsaved" | "saving" | "saved" | "error";

type UseAutosaveOptions<T> = {
  /** Current form values. A change (by deep-equality) schedules a save. */
  values: T;
  /** Performs the save. Resolve `false` to surface the error state. */
  onSave: (values: T) => Promise<boolean>;
  /** Idle time before saving. */
  debounceMs?: number;
  /** Skip autosave entirely (e.g. while values are invalid). */
  enabled?: boolean;
};

/**
 * Debounced autosave with explicit status reporting.
 *
 * Behaviour worth knowing:
 * - Saves only when values actually change, so idle editing never hits the DB.
 * - A save in flight defers the next one rather than racing it, which keeps
 *   writes ordered and bounds request volume.
 * - `beforeunload` warns when unsaved work exists, so closing the tab mid-edit
 *   cannot silently discard answers.
 */
export function useAutosave<T>({
  values,
  onSave,
  debounceMs = 1200,
  enabled = true,
}: UseAutosaveOptions<T>) {
  const [status, setStatus] = React.useState<SaveStatus>("idle");
  const [lastSavedAt, setLastSavedAt] = React.useState<Date | null>(null);

  const serialized = React.useMemo(() => JSON.stringify(values), [values]);
  const lastSavedRef = React.useRef<string>(serialized);
  const savingRef = React.useRef(false);
  const pendingRef = React.useRef(false);
  const valuesRef = React.useRef(values);
  valuesRef.current = values;

  const flush = React.useCallback(async () => {
    if (savingRef.current) {
      // Another save is running; let it finish and re-run afterwards.
      pendingRef.current = true;
      return;
    }

    const snapshot = JSON.stringify(valuesRef.current);
    if (snapshot === lastSavedRef.current) return;

    savingRef.current = true;
    setStatus("saving");
    try {
      const ok = await onSave(valuesRef.current);
      if (ok) {
        lastSavedRef.current = snapshot;
        setStatus("saved");
        setLastSavedAt(new Date());
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    } finally {
      savingRef.current = false;
      if (pendingRef.current) {
        pendingRef.current = false;
        void flush();
      }
    }
  }, [onSave]);

  React.useEffect(() => {
    if (!enabled) return;
    if (serialized === lastSavedRef.current) return;

    setStatus("unsaved");
    const timer = setTimeout(() => void flush(), debounceMs);
    return () => clearTimeout(timer);
  }, [serialized, enabled, debounceMs, flush]);

  const hasUnsavedChanges = serialized !== lastSavedRef.current;

  React.useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasUnsavedChanges]);

  /** Save immediately (Save & Continue / Save & Exit). */
  const saveNow = React.useCallback(async () => {
    const snapshot = JSON.stringify(valuesRef.current);
    if (snapshot === lastSavedRef.current) return true;

    setStatus("saving");
    try {
      const ok = await onSave(valuesRef.current);
      if (ok) {
        lastSavedRef.current = snapshot;
        setStatus("saved");
        setLastSavedAt(new Date());
        return true;
      }
      setStatus("error");
      return false;
    } catch {
      setStatus("error");
      return false;
    }
  }, [onSave]);

  return { status, lastSavedAt, hasUnsavedChanges, saveNow };
}
