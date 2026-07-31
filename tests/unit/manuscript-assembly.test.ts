import { describe, expect, it } from "vitest";

import { blocksToPlainText, parseBlocks, runsToText } from "@/lib/manuscript/parse-blocks";
import {
  buildTableOfContents,
  findDuplicateTocTitles,
} from "@/lib/manuscript/table-of-contents";
import {
  computeFileChecksum,
  computeManuscriptChecksum,
  shortChecksum,
} from "@/lib/manuscript/checksums";
import {
  hasBlockingIssues,
  summarizeIssues,
  validateDocumentStructure,
  validateHeadingHierarchy,
} from "@/lib/manuscript/document-validation";
import type { AssembledDocument, DocumentSection } from "@/lib/manuscript/document-types";

describe("parseBlocks", () => {
  it("turns the stored subset into canonical blocks", () => {
    const blocks = parseBlocks(
      "<h2>Heading</h2><p>Body text.</p><blockquote>Quoted.</blockquote>",
      "s1",
    );
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "paragraph", "quote"]);
  });

  it("preserves bold and italic as run formatting", () => {
    const blocks = parseBlocks("<p>plain <strong>bold</strong> <em>italic</em></p>", "s1");
    expect(blocks[0].kind).toBe("paragraph");
    if (blocks[0].kind !== "paragraph") return;
    const bold = blocks[0].runs.find((r) => r.bold);
    const italic = blocks[0].runs.find((r) => r.italic);
    expect(bold?.text).toBe("bold");
    expect(italic?.text).toBe("italic");
  });

  it("handles nested emphasis", () => {
    const blocks = parseBlocks("<p><strong><em>both</em></strong></p>", "s1");
    if (blocks[0].kind !== "paragraph") throw new Error("expected paragraph");
    expect(blocks[0].runs[0]).toMatchObject({ text: "both", bold: true, italic: true });
  });

  it("merges adjacent runs that share formatting", () => {
    // Two separate <strong> spans with nothing between them are one run.
    const blocks = parseBlocks("<p><strong>a</strong><strong>b</strong></p>", "s1");
    if (blocks[0].kind !== "paragraph") throw new Error("expected paragraph");
    expect(blocks[0].runs).toHaveLength(1);
    expect(blocks[0].runs[0].text).toBe("ab");
  });

  it("captures ordered and unordered lists with their items", () => {
    const blocks = parseBlocks(
      "<ul><li>One</li><li>Two</li></ul><ol><li>First</li></ol>",
      "s1",
    );
    expect(blocks).toHaveLength(2);
    if (blocks[0].kind !== "list" || blocks[1].kind !== "list")
      throw new Error("expected lists");
    expect(blocks[0].ordered).toBe(false);
    expect(blocks[0].items.map(runsToText)).toEqual(["One", "Two"]);
    expect(blocks[1].ordered).toBe(true);
  });

  it("gives every heading a unique id scoped to its section", () => {
    const a = parseBlocks("<h2>Same</h2>", "chapter-1");
    const b = parseBlocks("<h2>Same</h2>", "chapter-2");
    if (a[0].kind !== "heading" || b[0].kind !== "heading")
      throw new Error("expected headings");
    // Two chapters with the same heading text must not collide, or the
    // table of contents links both entries to the same place.
    expect(a[0].id).not.toBe(b[0].id);
  });

  it("sanitizes before parsing, so hostile markup never becomes a block", () => {
    const blocks = parseBlocks('<p onclick="x">Safe</p><script>bad()</script>', "s1");
    expect(blocks).toHaveLength(1);
    expect(blocksToPlainText(blocks)).toBe("Safe");
  });

  it("wraps loose text rather than dropping it", () => {
    expect(blocksToPlainText(parseBlocks("Just words", "s1"))).toBe("Just words");
  });

  it("decodes entities into real characters", () => {
    expect(blocksToPlainText(parseBlocks("<p>Tom &amp; Jerry</p>", "s1"))).toBe("Tom & Jerry");
  });

  it("returns nothing for empty input", () => {
    expect(parseBlocks("", "s1")).toEqual([]);
    expect(parseBlocks(null, "s1")).toEqual([]);
    expect(parseBlocks("<p></p>", "s1")).toEqual([]);
  });

  it("does not merge words across block boundaries in plain text", () => {
    const blocks = parseBlocks("<p>one</p><p>two</p>", "s1");
    expect(blocksToPlainText(blocks)).toBe("one\ntwo");
  });
});

// ---------------------------------------------------------------------------

function section(overrides: Partial<DocumentSection> = {}): DocumentSection {
  return {
    id: "chapter-1",
    role: "chapter",
    itemType: "chapter",
    title: "Chapter One",
    number: 1,
    blocks: [],
    wordCount: 100,
    includeInToc: true,
    sourceId: "src-1",
    sourceVersion: 1,
    ...overrides,
  };
}

describe("buildTableOfContents", () => {
  it("follows document order across front matter, chapters, and back matter", () => {
    const toc = buildTableOfContents([
      section({
        id: "fm-1",
        role: "front-matter",
        itemType: "preface",
        title: "Preface",
        number: null,
      }),
      section({ id: "chapter-1", title: "First", number: 1 }),
      section({
        id: "bm-1",
        role: "back-matter",
        itemType: "author-bio",
        title: "About",
        number: null,
      }),
    ]);
    expect(toc.map((e) => e.title)).toEqual(["Preface", "1. First", "About"]);
  });

  it("omits sections not marked for inclusion", () => {
    const toc = buildTableOfContents([
      section({
        id: "fm-1",
        role: "front-matter",
        title: "Copyright",
        includeInToc: false,
        number: null,
      }),
      section({ id: "chapter-1", title: "First", number: 1 }),
    ]);
    expect(toc).toHaveLength(1);
  });

  it("disambiguates duplicate ids rather than dropping an entry", () => {
    // A dropped entry loses a chapter from the reader's navigation; a
    // duplicated anchor sends them to the wrong one. Neither is acceptable,
    // so the id is made unique and both entries survive.
    const toc = buildTableOfContents([
      section({ id: "same", title: "A", number: 1 }),
      section({ id: "same", title: "B", number: 2 }),
    ]);
    expect(toc).toHaveLength(2);
    expect(new Set(toc.map((e) => e.id)).size).toBe(2);
  });

  it("includes major headings when asked, and not otherwise", () => {
    const withHeading = section({
      blocks: [{ kind: "heading", level: 2, runs: [{ text: "Inner" }], id: "chapter-1-h1" }],
    });
    expect(buildTableOfContents([withHeading])).toHaveLength(1);
    expect(
      buildTableOfContents([withHeading], { includeSectionHeadings: true, maxDepth: 2 }),
    ).toHaveLength(2);
  });

  it("leaves page numbers null for reflowable output", () => {
    const toc = buildTableOfContents([section()]);
    expect(toc[0].pageNumber).toBeNull();
  });
});

describe("findDuplicateTocTitles", () => {
  it("reports a repeated title as a judgement call, case-insensitively", () => {
    const toc = buildTableOfContents([
      section({ id: "a", role: "front-matter", title: "Introduction", number: null }),
      section({ id: "b", role: "chapter", title: "introduction", number: null }),
    ]);
    expect(findDuplicateTocTitles(toc)).toContain("introduction");
  });

  it("is empty when every title is distinct", () => {
    const toc = buildTableOfContents([
      section({ id: "a", title: "One", number: 1 }),
      section({ id: "b", title: "Two", number: 2 }),
    ]);
    expect(findDuplicateTocTitles(toc)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------

describe("computeManuscriptChecksum", () => {
  const base = {
    chapters: [
      { id: "c1", version: 3 },
      { id: "c2", version: 1 },
    ],
    frontMatter: [{ id: "f1", updatedAt: "2026-07-30T00:00:00.000Z" }],
    backMatter: [],
    title: "The Book",
    subtitle: "A Subtitle",
  };

  it("is stable for the same manuscript state", () => {
    expect(computeManuscriptChecksum(base)).toBe(computeManuscriptChecksum(base));
  });

  it("ignores the order rows came back in", () => {
    const reordered = { ...base, chapters: [...base.chapters].reverse() };
    expect(computeManuscriptChecksum(reordered)).toBe(computeManuscriptChecksum(base));
  });

  it("changes when a chapter is edited", () => {
    const edited = {
      ...base,
      chapters: [
        { id: "c1", version: 4 },
        { id: "c2", version: 1 },
      ],
    };
    expect(computeManuscriptChecksum(edited)).not.toBe(computeManuscriptChecksum(base));
  });

  it("changes when front matter is edited", () => {
    const edited = {
      ...base,
      frontMatter: [{ id: "f1", updatedAt: "2026-07-31T00:00:00.000Z" }],
    };
    expect(computeManuscriptChecksum(edited)).not.toBe(computeManuscriptChecksum(base));
  });

  it("changes when matter is enabled or disabled", () => {
    const withBack = {
      ...base,
      backMatter: [{ id: "b1", updatedAt: "2026-07-30T00:00:00.000Z" }],
    };
    expect(computeManuscriptChecksum(withBack)).not.toBe(computeManuscriptChecksum(base));
  });

  it("changes when the title changes", () => {
    expect(computeManuscriptChecksum({ ...base, title: "Different" })).not.toBe(
      computeManuscriptChecksum(base),
    );
  });

  it("distinguishes a null subtitle from an empty one only when it matters", () => {
    // Both mean "no subtitle" to a reader, and both must hash the same, or
    // clearing a subtitle would invalidate every export for no reason.
    const nullSub = computeManuscriptChecksum({ ...base, subtitle: null });
    const emptySub = computeManuscriptChecksum({ ...base, subtitle: "" });
    expect(nullSub).toBe(emptySub);
  });
});

describe("computeFileChecksum", () => {
  it("is stable and content-sensitive", () => {
    const a = new TextEncoder().encode("file bytes");
    const b = new TextEncoder().encode("file bytes");
    const c = new TextEncoder().encode("other bytes");
    expect(computeFileChecksum(a)).toBe(computeFileChecksum(b));
    expect(computeFileChecksum(a)).not.toBe(computeFileChecksum(c));
  });

  it("shortens for display without being used for comparison", () => {
    const full = computeFileChecksum(new TextEncoder().encode("x"));
    expect(shortChecksum(full)).toHaveLength(12);
    expect(full.startsWith(shortChecksum(full))).toBe(true);
  });
});

// ---------------------------------------------------------------------------

function makeDocument(sections: DocumentSection[]): AssembledDocument {
  return {
    schemaVersion: 1,
    metadata: {
      title: "T",
      subtitle: null,
      author: null,
      generatedAt: "2026-07-30T00:00:00.000Z",
      checksum: "abc",
    },
    sections,
    toc: buildTableOfContents(sections),
    wordCount: sections.reduce((n, s) => n + s.wordCount, 0),
  };
}

describe("validateDocumentStructure", () => {
  it("blocks a document with no sections", () => {
    const issues = validateDocumentStructure(makeDocument([]));
    expect(hasBlockingIssues(issues)).toBe(true);
  });

  it("blocks a document with no chapters", () => {
    const issues = validateDocumentStructure(
      makeDocument([section({ role: "front-matter", title: "Preface", number: null })]),
    );
    expect(hasBlockingIssues(issues)).toBe(true);
  });

  it("blocks when every chapter is empty", () => {
    const issues = validateDocumentStructure(makeDocument([section({ wordCount: 0 })]));
    expect(hasBlockingIssues(issues)).toBe(true);
  });

  it("passes a document with real content", () => {
    const issues = validateDocumentStructure(
      makeDocument([
        section({
          blocks: [{ kind: "paragraph", runs: [{ text: "Real prose." }] }],
          wordCount: 2,
        }),
      ]),
    );
    expect(hasBlockingIssues(issues)).toBe(false);
  });

  it("warns about a heading level that skips a step", () => {
    const issues = validateDocumentStructure(
      makeDocument([
        section({
          wordCount: 10,
          blocks: [{ kind: "heading", level: 3, runs: [{ text: "Deep" }], id: "h1" }],
        }),
      ]),
    );
    // Renders fine, navigates badly — a warning, not a block.
    expect(issues.some((i) => i.type === "malformed-content")).toBe(true);
    expect(hasBlockingIssues(issues)).toBe(false);
  });

  it("summarizes issues by severity", () => {
    const summary = summarizeIssues([
      {
        type: "empty-chapter",
        severity: "blocking",
        message: "",
        sectionId: null,
        sourceId: null,
      },
      {
        type: "empty-matter-item",
        severity: "warning",
        message: "",
        sectionId: null,
        sourceId: null,
      },
      {
        type: "empty-matter-item",
        severity: "warning",
        message: "",
        sectionId: null,
        sourceId: null,
      },
    ]);
    expect(summary).toEqual({ blocking: 1, warning: 2, info: 0 });
  });
});

describe("validateHeadingHierarchy", () => {
  it("accepts a clean descent", () => {
    const issues = validateHeadingHierarchy(
      [
        { kind: "heading", level: 2, runs: [{ text: "A" }], id: "h1" },
        { kind: "heading", level: 3, runs: [{ text: "B" }], id: "h2" },
        { kind: "heading", level: 2, runs: [{ text: "C" }], id: "h3" },
      ],
      "s1",
      null,
    );
    expect(issues).toEqual([]);
  });

  it("flags a jump of more than one level", () => {
    const issues = validateHeadingHierarchy(
      [{ kind: "heading", level: 3, runs: [{ text: "Orphan" }], id: "h1" }],
      "s1",
      null,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain("Orphan");
  });
});
