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
 * - **Every** save — debounced or explicit — goes through one promise chain.
 *   Two writes can therefore never overlap, which matters because some saves
 *   (the chapter plan) replace rows rather than patching them.
 * - Pending work is flushed on unmount, so client-side navigation (a step
 *   link in the sidebar) cannot discard an edit made inside the debounce
 *   window. `beforeunload` covers the close-the-tab case, which client-side
 *   navigation does not trigger.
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

  const valuesRef = React.useRef(values);
  valuesRef.current = values;
  const onSaveRef = React.useRef(onSave);
  onSaveRef.current = onSave;

  /** Tail of the save queue. Every save awaits the previous one. */
  const queueRef = React.useRef<Promise<boolean>>(Promise.resolve(true));

  /**
   * Queue a save. Because each call chains onto the previous one, a save
   * triggered while another is in flight waits rather than racing it — and by
   * the time it runs it re-reads the latest values, so it either persists
   * newer edits or finds nothing to do.
   */
  const enqueueSave = React.useCallback((): Promise<boolean> => {
    const run = queueRef.current.then(async (): Promise<boolean> => {
      const snapshot = JSON.stringify(valuesRef.current);
      if (snapshot === lastSavedRef.current) return true;

      setStatus("saving");
      try {
        const ok = await onSaveRef.current(valuesRef.current);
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
    });

    // Keep the chain alive even if this link rejects.
    queueRef.current = run.catch(() => true);
    return run;
  }, []);

  React.useEffect(() => {
    if (!enabled) return;
    if (serialized === lastSavedRef.current) return;

    setStatus("unsaved");
    const timer = setTimeout(() => void enqueueSave(), debounceMs);
    return () => clearTimeout(timer);
  }, [serialized, enabled, debounceMs, enqueueSave]);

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

  // Flush on unmount. Clearing the debounce timer without this would silently
  // drop the last edit whenever the user navigates within the app.
  React.useEffect(() => {
    return () => {
      if (JSON.stringify(valuesRef.current) !== lastSavedRef.current) {
        void enqueueSave();
      }
    };
  }, [enqueueSave]);

  /** Save immediately and report success (Save & continue / exit / back). */
  const saveNow = React.useCallback(() => enqueueSave(), [enqueueSave]);

  return { status, lastSavedAt, hasUnsavedChanges, saveNow };
}
