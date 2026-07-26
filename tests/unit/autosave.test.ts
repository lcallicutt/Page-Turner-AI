import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

import { useAutosave } from "@/hooks/use-autosave";

/**
 * Regression tests for autosave ordering and durability.
 *
 * Chapter saves replace every row for a project, so two overlapping writes —
 * or a dropped final write — mean real data loss. These tests pin that
 * behaviour down.
 */

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("useAutosave", () => {
  it("never runs two saves concurrently", async () => {
    const first = deferred<boolean>();
    let inFlight = 0;
    let maxConcurrent = 0;

    const onSave = vi.fn(async () => {
      inFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      const result = await first.promise;
      inFlight -= 1;
      return result;
    });

    const { result, rerender } = renderHook(
      ({ values }) => useAutosave({ values, onSave, debounceMs: 1 }),
      { initialProps: { values: { a: 1 } } },
    );

    // Let the debounced save actually start and block on `first`.
    rerender({ values: { a: 2 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(inFlight).toBe(1);

    // Now request an explicit save while the first is still in flight —
    // the exact overlap that used to bypass serialization.
    rerender({ values: { a: 3 } });
    let explicit!: Promise<boolean>;
    act(() => {
      explicit = result.current.saveNow();
    });

    await act(async () => {
      first.resolve(true);
      await explicit;
    });

    expect(maxConcurrent).toBe(1);
  });

  it("reports failure to the caller so navigation can be blocked", async () => {
    const onSave = vi.fn(async () => false);

    const { result, rerender } = renderHook(
      ({ values }) => useAutosave({ values, onSave, debounceMs: 10_000 }),
      { initialProps: { values: { a: 1 } } },
    );

    rerender({ values: { a: 2 } });

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.saveNow();
    });

    expect(outcome).toBe(false);
    expect(result.current.status).toBe("error");
  });

  it("does not save when nothing changed", async () => {
    const onSave = vi.fn(async () => true);

    const { result } = renderHook(() =>
      useAutosave({ values: { a: 1 }, onSave, debounceMs: 0 }),
    );

    await act(async () => {
      await result.current.saveNow();
    });

    expect(onSave).not.toHaveBeenCalled();
  });

  it("flushes pending work when the component unmounts", async () => {
    const onSave = vi.fn(async () => true);

    const { rerender, unmount } = renderHook(
      ({ values }) => useAutosave({ values, onSave, debounceMs: 10_000 }),
      { initialProps: { values: { a: 1 } } },
    );

    // Edit, then navigate away before the debounce fires. Without an unmount
    // flush this edit would be discarded.
    rerender({ values: { a: 2 } });
    expect(onSave).not.toHaveBeenCalled();

    await act(async () => {
      unmount();
      await Promise.resolve();
    });

    expect(onSave).toHaveBeenCalledWith({ a: 2 });
  });

  it("does not flush on unmount when everything is already saved", async () => {
    const onSave = vi.fn(async () => true);

    const { unmount } = renderHook(() =>
      useAutosave({ values: { a: 1 }, onSave, debounceMs: 10_000 }),
    );

    await act(async () => {
      unmount();
      await Promise.resolve();
    });

    expect(onSave).not.toHaveBeenCalled();
  });
});
