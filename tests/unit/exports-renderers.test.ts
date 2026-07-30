import { describe, expect, it } from "vitest";
import JSZip from "jszip";

import { renderDocx } from "@/lib/exports/renderers/docx-renderer";
import { renderPdf } from "@/lib/exports/renderers/pdf-renderer";
import {
  FORMAT_PRESETS,
  defaultPresetSettings,
  findPreset,
} from "@/lib/exports/format-presets";
import { AVAILABLE_FONTS, isKnownFont, resolveFont } from "@/lib/exports/fonts";
import { buildTableOfContents } from "@/lib/manuscript/table-of-contents";
import { parseBlocks } from "@/lib/manuscript/parse-blocks";
import type { AssembledDocument, DocumentSection } from "@/lib/manuscript/document-types";
import type { FormatProfile } from "@/db/schema";

function profileFrom(presetKey: string): FormatProfile {
  const preset = findPreset(presetKey) ?? { settings: defaultPresetSettings() };
  return {
    id: "profile-1",
    userId: "user-1",
    projectId: "project-1",
    profileName: "Test",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...preset.settings,
  } as FormatProfile;
}

function section(
  number: number | null,
  title: string,
  html: string,
  role: DocumentSection["role"] = "chapter",
): DocumentSection {
  const id = role === "chapter" ? `chapter-${number}` : `${role}-${title}`;
  return {
    id,
    role,
    itemType: role === "chapter" ? "chapter" : "custom",
    title,
    number,
    blocks: parseBlocks(html, id),
    wordCount: html
      .replace(/<[^>]*>/g, " ")
      .split(/\s+/)
      .filter(Boolean).length,
    includeInToc: true,
    sourceId: `src-${title}`,
    sourceVersion: 1,
  };
}

function makeDocument(sections: DocumentSection[]): AssembledDocument {
  return {
    schemaVersion: 1,
    metadata: {
      title: "The Test Book",
      subtitle: "A Subtitle For Testing",
      author: "A. Author",
      generatedAt: "2026-07-30T00:00:00.000Z",
      checksum: "deadbeef",
    },
    sections,
    toc: buildTableOfContents(sections),
    wordCount: sections.reduce((n, s) => n + s.wordCount, 0),
  };
}

const RICH = `
  <h2>A Section Heading</h2>
  <p>Plain body text with <strong>bold</strong> and <em>italic</em> and <strong><em>both</em></strong>.</p>
  <blockquote>A quoted passage worth setting apart.</blockquote>
  <ul><li>First bullet</li><li>Second bullet</li></ul>
  <ol><li>First numbered</li><li>Second numbered</li></ol>
  <h3>A Sub Heading</h3>
  <p>${"More prose to give the renderer something to paginate. ".repeat(20)}</p>
`;

const DOCUMENT = makeDocument([
  section(null, "Copyright", "<p>Copyright 2026.</p>", "front-matter"),
  section(1, "Getting Started", RICH),
  section(2, "Going Deeper", RICH),
  section(null, "About the Author", "<p>A. Author writes books.</p>", "back-matter"),
]);

/** A .docx is a zip; read the main document part out of it. */
async function documentXml(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  return zip.files["word/document.xml"].async("string");
}

// ---------------------------------------------------------------------------

describe("fonts", () => {
  it("offers only fonts that need no embedding", () => {
    // Everything here is a PDF base-14 face, so no font file has to exist
    // on the server and nothing is downloaded at render time.
    const base14 = new Set([
      "Times-Roman",
      "Times-Bold",
      "Times-Italic",
      "Times-BoldItalic",
      "Helvetica",
      "Helvetica-Bold",
      "Helvetica-Oblique",
      "Helvetica-BoldOblique",
      "Courier",
      "Courier-Bold",
      "Courier-Oblique",
      "Courier-BoldOblique",
    ]);
    for (const font of AVAILABLE_FONTS) {
      for (const face of Object.values(font.pdf)) {
        expect(base14.has(face), `${face} is not a PDF base font`).toBe(true);
      }
    }
  });

  it("provides all four styles for every font", () => {
    for (const font of AVAILABLE_FONTS) {
      expect(font.pdf.regular).toBeTruthy();
      expect(font.pdf.bold).toBeTruthy();
      expect(font.pdf.italic).toBeTruthy();
      expect(font.pdf.boldItalic).toBeTruthy();
    }
  });

  it("falls back rather than throwing on an unknown key", () => {
    // A profile can outlive a font list; falling back yields a slightly
    // different book, throwing yields no book at all.
    expect(resolveFont("a-font-that-was-removed").key).toBe("serif-default");
    expect(resolveFont(null).key).toBe("serif-default");
    expect(isKnownFont("a-font-that-was-removed")).toBe(false);
  });
});

describe("format presets", () => {
  it("offers the five documented presets", () => {
    expect(FORMAT_PRESETS.map((p) => p.key)).toEqual([
      "clean-ebook",
      "professional-guide",
      "workbook",
      "minimal-nonfiction",
      "standard-print-draft",
    ]);
  });

  it("names only fonts that can actually be rendered", () => {
    for (const preset of FORMAT_PRESETS) {
      expect(isKnownFont(preset.settings.bodyFontFamily), preset.key).toBe(true);
      expect(isKnownFont(preset.settings.headingFontFamily), preset.key).toBe(true);
    }
  });

  it("gives the ebook preset no page geometry", () => {
    // A reflowable ebook has no pages, so margins and page numbers would
    // be meaningless promises.
    const ebook = findPreset("clean-ebook")!;
    expect(ebook.settings.pageWidth).toBeNull();
    expect(ebook.settings.pageHeight).toBeNull();
    expect(ebook.settings.pageNumberPosition).toBe("none");
  });

  it("gives print presets a wider inside margin for the binding", () => {
    for (const preset of FORMAT_PRESETS.filter((p) => p.intendedFor === "print")) {
      expect(
        preset.settings.insideMargin,
        `${preset.key} should reserve gutter space`,
      ).toBeGreaterThan(preset.settings.outsideMargin ?? 0);
    }
  });

  it("has exactly one default", () => {
    expect(FORMAT_PRESETS.filter((p) => p.settings.isDefault)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------

describe("DOCX renderer", () => {
  it("produces a valid, non-empty zip archive", async () => {
    const { buffer } = await renderDocx(DOCUMENT, profileFrom("professional-guide"));
    expect(buffer.length).toBeGreaterThan(0);
    // A .docx is a zip; "PK" is the archive magic number.
    expect(buffer.subarray(0, 2).toString("latin1")).toBe("PK");
  });

  it("contains the parts a Word document needs", async () => {
    const { buffer } = await renderDocx(DOCUMENT, profileFrom("professional-guide"));
    const files = Object.keys((await JSZip.loadAsync(buffer)).files);
    expect(files).toContain("[Content_Types].xml");
    expect(files).toContain("word/document.xml");
    expect(files.some((f) => f.startsWith("word/styles"))).toBe(true);
  });

  it("keeps the manuscript text in the document, not flattened away", async () => {
    const { buffer } = await renderDocx(DOCUMENT, profileFrom("professional-guide"));
    const xml = await documentXml(buffer);
    expect(xml).toContain("Getting Started");
    expect(xml).toContain("Going Deeper");
    expect(xml).toContain("A quoted passage worth setting apart.");
    expect(xml).toContain("About the Author");
  });

  it("uses semantic heading styles rather than hand-set sizes", async () => {
    const { buffer } = await renderDocx(DOCUMENT, profileFrom("professional-guide"));
    const xml = await documentXml(buffer);
    // This is what makes Word's navigation pane and the TOC field work,
    // and what a screen reader follows.
    expect(xml).toMatch(/w:pStyle w:val="Heading1"/);
    expect(xml).toMatch(/w:pStyle w:val="Heading2"/);
  });

  it("emits a real table-of-contents field, not a typed list", async () => {
    const { buffer } = await renderDocx(DOCUMENT, profileFrom("professional-guide"));
    const xml = await documentXml(buffer);
    // A typed list would be wrong the moment the author added a sentence.
    expect(xml).toContain("TOC");
    expect(xml).toMatch(/w:fldChar|instrText/);
  });

  it("preserves bold and italic as formatting", async () => {
    const { buffer } = await renderDocx(DOCUMENT, profileFrom("professional-guide"));
    const xml = await documentXml(buffer);
    expect(xml).toMatch(/<w:b\b|<w:b\/>/);
    expect(xml).toMatch(/<w:i\b|<w:i\/>/);
  });

  it("keeps lists as lists", async () => {
    const { buffer } = await renderDocx(DOCUMENT, profileFrom("professional-guide"));
    const xml = await documentXml(buffer);
    expect(xml).toContain("numPr");
  });

  it("carries the book's metadata", async () => {
    const { buffer } = await renderDocx(DOCUMENT, profileFrom("professional-guide"));
    const zip = await JSZip.loadAsync(buffer);
    const core = Object.keys(zip.files).find((f) => f.includes("core.xml"));
    expect(core).toBeDefined();
    expect(await zip.files[core!].async("string")).toContain("The Test Book");
  });

  it("renders under every preset", async () => {
    for (const preset of FORMAT_PRESETS) {
      const { buffer } = await renderDocx(DOCUMENT, profileFrom(preset.key));
      expect(buffer.length, preset.key).toBeGreaterThan(1000);
    }
  });

  it("reports sections that rendered empty", async () => {
    const withEmpty = makeDocument([
      section(1, "Real", "<p>Content.</p>"),
      section(2, "Hollow", ""),
    ]);
    const { emptySections } = await renderDocx(withEmpty, profileFrom("professional-guide"));
    expect(emptySections).toContain("Hollow");
  });
});

// ---------------------------------------------------------------------------

describe("PDF renderer", () => {
  it("produces a valid, non-empty PDF", async () => {
    const { buffer } = await renderPdf(DOCUMENT, profileFrom("standard-print-draft"));
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    // A truncated PDF has no trailer; readers reject it.
    expect(buffer.subarray(-1024).toString("latin1")).toContain("%%EOF");
  });

  it("paginates a multi-page book", async () => {
    const { pageCount } = await renderPdf(DOCUMENT, profileFrom("standard-print-draft"));
    // Title page, contents, and four sections that each start a new page.
    expect(pageCount).toBeGreaterThanOrEqual(5);
  });

  it("scales its page count with the manuscript", async () => {
    const longer = makeDocument([
      section(1, "One", `<p>${"word ".repeat(4000)}</p>`),
      section(2, "Two", `<p>${"word ".repeat(4000)}</p>`),
    ]);
    const short = await renderPdf(DOCUMENT, profileFrom("standard-print-draft"));
    const long = await renderPdf(longer, profileFrom("standard-print-draft"));
    expect(long.pageCount).toBeGreaterThan(short.pageCount);
  });

  it("records where each section starts, for the table of contents", async () => {
    const { pageMap } = await renderPdf(DOCUMENT, profileFrom("standard-print-draft"));
    expect(pageMap.get("1. Getting Started")).toBeGreaterThan(0);
    expect(pageMap.get("2. Going Deeper")).toBeGreaterThan(pageMap.get("1. Getting Started")!);
  });

  it("carries document metadata", async () => {
    const { buffer } = await renderPdf(DOCUMENT, profileFrom("standard-print-draft"));
    const text = buffer.toString("latin1");
    expect(text).toContain("PageTurner AI");
  });

  it("renders under every preset", async () => {
    for (const preset of FORMAT_PRESETS) {
      const { buffer, pageCount } = await renderPdf(DOCUMENT, profileFrom(preset.key));
      expect(buffer.subarray(0, 5).toString("latin1"), preset.key).toBe("%PDF-");
      expect(pageCount, preset.key).toBeGreaterThan(0);
    }
  });

  it("renders a reflowable profile at a readable size rather than refusing", async () => {
    // An author asking for a PDF of an ebook profile wants something to
    // read, not an error.
    const { buffer, pageCount } = await renderPdf(DOCUMENT, profileFrom("clean-ebook"));
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pageCount).toBeGreaterThan(0);
  });

  it("renders a book with no author and no subtitle", async () => {
    // pdfkit calls .valueOf() on every `info` entry, so a key set to
    // undefined crashes the render. A title page without a "by" line is
    // completely normal, so this must work.
    const anonymous: AssembledDocument = {
      ...DOCUMENT,
      metadata: { ...DOCUMENT.metadata, author: null, subtitle: null },
    };
    const { buffer, pageCount } = await renderPdf(anonymous, profileFrom("professional-guide"));
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pageCount).toBeGreaterThan(0);
  });

  it("handles a document with a single short chapter", async () => {
    const tiny = makeDocument([section(1, "Only", "<p>Three words here.</p>")]);
    const { buffer, pageCount } = await renderPdf(tiny, profileFrom("minimal-nonfiction"));
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pageCount).toBeGreaterThanOrEqual(2);
  });
});
