import { describe, expect, it } from "vitest";

import {
  buildExportFileName,
  buildStorageKey,
  contentDisposition,
  mimeTypeFor,
  slugifyTitle,
} from "@/lib/exports/file-naming";
import {
  canProceed,
  summaryText,
  validateAfterExport,
  validateBeforeExport,
} from "@/lib/exports/export-validation";
import { defaultPresetSettings, findPreset } from "@/lib/exports/format-presets";
import { buildTableOfContents } from "@/lib/manuscript/table-of-contents";
import type { AssembledDocument, DocumentSection } from "@/lib/manuscript/document-types";
import type { FormatProfile } from "@/db/schema";

/**
 * A filename derived from a book title is user input that reaches a
 * filesystem, an HTTP header, and a storage key. These tests are the
 * record of what the sanitizer guarantees.
 */
describe("slugifyTitle", () => {
  it("produces a readable slug from an ordinary title", () => {
    expect(slugifyTitle("The Manager's First 90 Days")).toBe("the-managers-first-90-days");
  });

  it("folds accents to their base letters rather than dropping them", () => {
    expect(slugifyTitle("Café Résumé")).toBe("cafe-resume");
  });

  it("strips path traversal entirely", () => {
    // Not by detecting "..", but by permitting so little that it cannot
    // be spelled.
    expect(slugifyTitle("../../etc/passwd")).toBe("etc-passwd");
    expect(slugifyTitle("../../../")).toBe("manuscript");
    expect(slugifyTitle("/absolute/path")).toBe("absolute-path");
    expect(slugifyTitle("C:\\Windows\\System32")).toBe("c-windows-system32");
  });

  it("strips characters that would break an HTTP header", () => {
    const slug = slugifyTitle('Book"\r\nX-Injected: yes');
    expect(slug).not.toContain('"');
    expect(slug).not.toContain("\r");
    expect(slug).not.toContain("\n");
  });

  it("strips null bytes and control characters", () => {
    expect(slugifyTitle("book\u0000name")).toBe("book-name");
  });

  it("never produces an empty name", () => {
    expect(slugifyTitle("")).toBe("manuscript");
    expect(slugifyTitle(null)).toBe("manuscript");
    expect(slugifyTitle("!!!")).toBe("manuscript");
    expect(slugifyTitle("   ")).toBe("manuscript");
  });

  it("avoids Windows reserved names", () => {
    // A book legitimately called "Aux" would otherwise download as a file
    // Windows refuses to create.
    expect(slugifyTitle("AUX")).toBe("aux-book");
    expect(slugifyTitle("con")).toBe("con-book");
    expect(slugifyTitle("COM1")).toBe("com1-book");
  });

  it("bounds the length and never ends in a separator", () => {
    const slug = slugifyTitle("word ".repeat(100));
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("emits only lowercase letters, digits, and hyphens", () => {
    for (const title of [
      "Emoji 🎉 Book",
      "Ünïcödé",
      "<script>alert(1)</script>",
      "a/b\\c:d*e?f",
      "日本語のタイトル",
    ]) {
      expect(slugifyTitle(title)).toMatch(/^[a-z0-9-]+$/);
    }
  });
});

describe("buildExportFileName", () => {
  const date = new Date("2026-07-30T12:00:00Z");

  it("includes the title, date, and extension", () => {
    expect(buildExportFileName({ title: "My Book", type: "docx", date })).toBe(
      "my-book-2026-07-30.docx",
    );
  });

  it("marks a draft in the filename, not only in the UI", () => {
    expect(buildExportFileName({ title: "My Book", type: "pdf", date, isDraft: true })).toBe(
      "my-book-draft-2026-07-30.pdf",
    );
  });

  it("includes a version when there is one", () => {
    expect(buildExportFileName({ title: "My Book", type: "docx", version: 3, date })).toBe(
      "my-book-v3-2026-07-30.docx",
    );
  });

  it("omits a zero or missing version rather than writing v0", () => {
    expect(buildExportFileName({ title: "My Book", type: "docx", version: 0, date })).toBe(
      "my-book-2026-07-30.docx",
    );
    expect(buildExportFileName({ title: "My Book", type: "docx", version: null, date })).toBe(
      "my-book-2026-07-30.docx",
    );
  });

  it("never contains a database id", () => {
    // An id in a filename leaks internal structure into something the
    // author will email, upload, and store, for no benefit.
    const name = buildExportFileName({ title: "My Book", type: "docx", date });
    expect(name).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it("keeps the right extension for every type", () => {
    expect(buildExportFileName({ title: "B", type: "docx", date })).toMatch(/\.docx$/);
    expect(buildExportFileName({ title: "B", type: "pdf", date })).toMatch(/\.pdf$/);
    expect(buildExportFileName({ title: "B", type: "markdown", date })).toMatch(/\.md$/);
  });
});

describe("buildStorageKey", () => {
  it("namespaces by user and export so two authors cannot collide", () => {
    const key = buildStorageKey("user-1", "export-1", "book.docx");
    expect(key).toBe("exports/user-1/export-1/book.docx");
  });

  it("cannot be escaped by a hostile id", () => {
    const key = buildStorageKey("../../root", "../etc", "../../passwd");
    expect(key).not.toContain("..");
    expect(key.startsWith("exports/")).toBe(true);
  });
});

describe("contentDisposition", () => {
  it("quotes the filename", () => {
    expect(contentDisposition("my-book.docx")).toBe('attachment; filename="my-book.docx"');
  });

  it("cannot be used to inject a header", () => {
    const header = contentDisposition('evil".\r\nSet-Cookie: x=1');
    expect(header).not.toContain("\r");
    expect(header).not.toContain("\n");
    expect(header.match(/"/g)).toHaveLength(2);
  });
});

describe("mimeTypeFor", () => {
  it("returns the real Office MIME type for DOCX", () => {
    expect(mimeTypeFor("docx")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
  });
  it("returns application/pdf for PDF", () => {
    expect(mimeTypeFor("pdf")).toBe("application/pdf");
  });
});

// ---------------------------------------------------------------------------

function profile(overrides: Partial<FormatProfile> = {}): FormatProfile {
  return {
    id: "p",
    userId: "u",
    projectId: "pr",
    profileName: "T",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...defaultPresetSettings(),
    ...overrides,
  } as FormatProfile;
}

function section(words: number, title = "Chapter One"): DocumentSection {
  return {
    id: "chapter-1",
    role: "chapter",
    itemType: "chapter",
    title,
    number: 1,
    blocks: words > 0 ? [{ kind: "paragraph", runs: [{ text: "word ".repeat(words) }] }] : [],
    wordCount: words,
    includeInToc: true,
    sourceId: "src-1",
    sourceVersion: 1,
  };
}

function doc(sections: DocumentSection[]): AssembledDocument {
  return {
    schemaVersion: 1,
    metadata: {
      title: "T",
      subtitle: null,
      author: null,
      generatedAt: "2026-07-30T00:00:00.000Z",
      checksum: "c",
    },
    sections,
    toc: buildTableOfContents(sections),
    wordCount: sections.reduce((n, s) => n + s.wordCount, 0),
  };
}

describe("pre-export validation", () => {
  const healthy = {
    document: doc([section(500)]),
    assemblyIssues: [],
    profile: profile(),
    blockingFindingCount: 0,
  };

  it("passes a healthy manuscript", () => {
    const outcome = validateBeforeExport({ ...healthy, mode: "final" });
    expect(outcome.status).toBe("passed");
    expect(canProceed(outcome, "final")).toBe(true);
  });

  it("records passing checks, not only failures", () => {
    // A report that lists only problems cannot answer "was this checked?".
    const outcome = validateBeforeExport({ ...healthy, mode: "draft" });
    expect(outcome.checks.filter((c) => c.passed).length).toBeGreaterThan(3);
  });

  it("blocks when there are no chapters", () => {
    const outcome = validateBeforeExport({ ...healthy, document: doc([]), mode: "draft" });
    expect(outcome.blockingCount).toBeGreaterThan(0);
    expect(canProceed(outcome, "draft")).toBe(false);
  });

  it("blocks when no chapter has content", () => {
    const outcome = validateBeforeExport({
      ...healthy,
      document: doc([section(0)]),
      mode: "draft",
    });
    expect(canProceed(outcome, "draft")).toBe(false);
  });

  it("lets a draft through with an empty chapter but stops a final", () => {
    const mixed = doc([section(500), section(0, "Unwritten")]);
    // Reading a partial book on a tablet tonight is a legitimate thing to
    // want; publishing one is not.
    expect(
      canProceed(validateBeforeExport({ ...healthy, document: mixed, mode: "draft" }), "draft"),
    ).toBe(true);
    expect(
      canProceed(validateBeforeExport({ ...healthy, document: mixed, mode: "final" }), "final"),
    ).toBe(false);
  });

  it("lets a draft through with open blocking findings but stops a final", () => {
    const withFindings = { ...healthy, blockingFindingCount: 2 };
    expect(canProceed(validateBeforeExport({ ...withFindings, mode: "draft" }), "draft")).toBe(
      true,
    );
    expect(canProceed(validateBeforeExport({ ...withFindings, mode: "final" }), "final")).toBe(
      false,
    );
  });

  it("blocks a page size no printer would accept", () => {
    const outcome = validateBeforeExport({
      ...healthy,
      profile: profile({ pageWidth: 10, pageHeight: 10 }),
      mode: "draft",
    });
    expect(
      outcome.checks.some((c) => c.validationType === "invalid-page-size" && !c.passed),
    ).toBe(true);
    expect(canProceed(outcome, "draft")).toBe(false);
  });

  it("blocks margins that leave no room for text", () => {
    const outcome = validateBeforeExport({
      ...healthy,
      profile: profile({ insideMargin: 400, outsideMargin: 400 }),
      mode: "draft",
    });
    expect(outcome.checks.some((c) => c.validationType === "invalid-margin" && !c.passed)).toBe(
      true,
    );
  });

  it("accepts a reflowable profile with no page geometry", () => {
    const outcome = validateBeforeExport({
      ...healthy,
      profile: profile(findPreset("clean-ebook")!.settings as Partial<FormatProfile>),
      mode: "final",
    });
    expect(outcome.status).toBe("passed");
  });

  it("warns rather than blocks on an unavailable font", () => {
    const outcome = validateBeforeExport({
      ...healthy,
      profile: profile({ bodyFontFamily: "a-font-that-does-not-exist" }),
      mode: "draft",
    });
    expect(outcome.blockingCount).toBe(0);
    expect(outcome.warningCount).toBeGreaterThan(0);
  });
});

describe("post-export validation", () => {
  const document = doc([section(500)]);
  const checksum = "a".repeat(64);

  it("passes a well-formed DOCX", () => {
    const bytes = Buffer.concat([
      Buffer.from("PK\u0003\u0004"),
      Buffer.alloc(2000, 1),
      Buffer.from("PK\u0005\u0006"),
    ]);
    const outcome = validateAfterExport({ bytes, type: "docx", document, checksum });
    expect(outcome.blockingCount).toBe(0);
  });

  it("blocks a DOCX that is not a zip", () => {
    const outcome = validateAfterExport({
      bytes: Buffer.alloc(2000, 1),
      type: "docx",
      document,
      checksum,
    });
    expect(outcome.blockingCount).toBeGreaterThan(0);
  });

  it("passes a well-formed PDF", () => {
    const bytes = Buffer.concat([
      Buffer.from("%PDF-1.3\n"),
      Buffer.alloc(2000, 32),
      Buffer.from("\ntrailer\n%%EOF\n"),
    ]);
    const outcome = validateAfterExport({
      bytes,
      type: "pdf",
      document,
      pageCount: 5,
      checksum,
    });
    expect(outcome.blockingCount).toBe(0);
  });

  it("blocks a truncated PDF", () => {
    // No trailer means a reader cannot find the object table. Handing this
    // to an author as a download is worse than reporting a failure.
    const bytes = Buffer.concat([Buffer.from("%PDF-1.3\n"), Buffer.alloc(2000, 32)]);
    const outcome = validateAfterExport({ bytes, type: "pdf", document, checksum });
    expect(outcome.blockingCount).toBeGreaterThan(0);
  });

  it("blocks a PDF with no pages", () => {
    const bytes = Buffer.concat([
      Buffer.from("%PDF-1.3\n"),
      Buffer.alloc(2000, 32),
      Buffer.from("\n%%EOF\n"),
    ]);
    const outcome = validateAfterExport({
      bytes,
      type: "pdf",
      document,
      pageCount: 0,
      checksum,
    });
    expect(outcome.blockingCount).toBeGreaterThan(0);
  });

  it("blocks an empty file", () => {
    const outcome = validateAfterExport({
      bytes: Buffer.alloc(0),
      type: "pdf",
      document,
      checksum,
    });
    expect(outcome.blockingCount).toBeGreaterThan(0);
  });

  it("warns about sections that rendered empty", () => {
    const bytes = Buffer.concat([Buffer.from("PK\u0003\u0004"), Buffer.alloc(2000, 1)]);
    const outcome = validateAfterExport({
      bytes,
      type: "docx",
      document,
      checksum,
      emptySections: ["Dedication"],
    });
    expect(outcome.warningCount).toBeGreaterThan(0);
  });
});

describe("summaryText", () => {
  it("reports a clean run by count", () => {
    const outcome = validateBeforeExport({
      document: doc([section(500)]),
      assemblyIssues: [],
      profile: profile(),
      blockingFindingCount: 0,
      mode: "final",
    });
    expect(summaryText(outcome)).toMatch(/All \d+ checks passed\./);
  });
});
