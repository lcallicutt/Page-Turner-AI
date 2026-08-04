import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { MetadataForm, type MetadataView } from "@/components/publishing/metadata-form";

/**
 * Bugbot finding: "Metadata page crashes without row" —
 * app/dashboard/projects/[projectId]/publishing/metadata/page.tsx#L71-L72
 * builds `baseUpdatedAt: row?.updatedAt.toISOString() ?? null`.
 *
 * Verified directly: optional chaining short-circuits the *entire* chain
 * it is part of, not just the immediate property access. `row?.updatedAt`
 * evaluating to `undefined` (because `row` is nullish) means the
 * `.toISOString()` call that follows is *inside* the same optional chain
 * and is never reached — the whole expression short-circuits to
 * `undefined` before `.toISOString()` would run. This is standard
 * ECMAScript optional-chaining semantics (not merely a case that happens
 * not to throw here), confirmed by direct execution below and matching
 * `node -e` output recorded in the Bugbot thread reply. No code change
 * was made for this finding — only this regression test, proving the
 * exact first-visit/no-row shape (`row` undefined, so `initial.baseUpdatedAt: null`)
 * renders without error.
 */
// A function parameter, not a locally-narrowed const, so TypeScript keeps
// the full `{ updatedAt: Date } | undefined` union at every call site
// instead of narrowing an always-`undefined` const to `never`.
function baseUpdatedAtFrom(row: { updatedAt: Date } | undefined): string | null {
  return row?.updatedAt.toISOString() ?? null;
}

describe("row?.updatedAt.toISOString() ?? null is safe when row is undefined", () => {
  it("does not throw and yields null", () => {
    expect(() => baseUpdatedAtFrom(undefined)).not.toThrow();
    expect(baseUpdatedAtFrom(undefined)).toBeNull();
  });

  it("still reads the real value when row is present", () => {
    expect(baseUpdatedAtFrom({ updatedAt: new Date("2026-01-01T00:00:00.000Z") })).toBe(
      "2026-01-01T00:00:00.000Z",
    );
  });
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const saveMetadataActionMock = vi.fn();
vi.mock("@/lib/actions/publishing", () => ({
  saveMetadataAction: (input: unknown) => saveMetadataActionMock(input),
}));

const INITIAL: MetadataView = {
  language: "English",
  bookTitle: null,
  subtitle: null,
  seriesName: null,
  seriesNumber: null,
  editionNumber: null,
  authorName: null,
  contributors: [],
  publisherName: null,
  imprintName: null,
  publicationDate: null,
  primaryAudience: null,
  minimumReaderAge: null,
  maximumReaderAge: null,
  adultContentFlag: false,
  publicDomainFlag: false,
  aiContentDisclosureNotes: null,
  metadataNotes: null,
  baseUpdatedAt: null,
};

describe("MetadataForm", () => {
  it("renders on a common first visit, when no book_metadata row exists yet", () => {
    render(
      <MetadataForm
        projectId="11111111-1111-4111-8111-111111111111"
        initial={INITIAL}
        manuscriptTitle="My Book"
      />,
    );
    expect(screen.getByRole("button", { name: /save metadata/i })).toBeInTheDocument();
  });

  it("adopts the server's fresh token after a save, so a second save sends the new token rather than the stale one it mounted with", async () => {
    const user = userEvent.setup();
    saveMetadataActionMock
      .mockResolvedValueOnce({ ok: true, data: { updatedAt: "2026-02-02T00:00:00.000Z" } })
      .mockResolvedValueOnce({ ok: true, data: { updatedAt: "2026-02-03T00:00:00.000Z" } });

    render(
      <MetadataForm
        projectId="11111111-1111-4111-8111-111111111111"
        initial={INITIAL}
        manuscriptTitle="My Book"
      />,
    );

    const titleInput = screen.getByLabelText(/book title/i);
    await user.type(titleInput, "A");
    await user.click(screen.getByRole("button", { name: /save metadata/i }));
    expect(saveMetadataActionMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ baseUpdatedAt: null }),
    );

    await user.type(titleInput, "B");
    await user.click(screen.getByRole("button", { name: /save metadata/i }));
    expect(saveMetadataActionMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ baseUpdatedAt: "2026-02-02T00:00:00.000Z" }),
    );
  });
});
