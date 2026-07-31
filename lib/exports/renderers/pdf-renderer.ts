import "server-only";
import PDFDocument from "pdfkit";
import type { FormatProfile } from "@/db/schema";
import type {
  AssembledDocument,
  BlockNode,
  DocumentSection,
  TextRun,
} from "@/lib/manuscript/document-types";
import { resolveFont, type FontDefinition } from "../fonts";

/**
 * Render the assembled manuscript to a PDF.
 *
 * Server-side with pdfkit rather than a headless browser. A browser print
 * pipeline gives unreliable pagination, needs a Chromium process per
 * export, and produces a PDF with no structure in it. pdfkit lays the text
 * out itself, so page breaks are deterministic and a 300-page book renders
 * the same way every time.
 *
 * Only the 14 PDF base fonts are used, so nothing is embedded and no font
 * file has to exist on the server. See lib/exports/fonts.ts for why that
 * trade is worth making.
 *
 * The table of contents is generated in two passes: the first lays out the
 * body and records which page each section landed on, the second writes
 * the whole document with a real TOC. Guessing the page numbers in one
 * pass is how a table of contents ends up off by one for the entire back
 * half of a book.
 */

export interface PdfRenderResult {
  buffer: Buffer;
  pageCount: number;
  /** Section title → first page number, for validation and display. */
  pageMap: Map<string, number>;
}

type Doc = InstanceType<typeof PDFDocument>;

export async function renderPdf(
  document: AssembledDocument,
  profile: FormatProfile,
): Promise<PdfRenderResult> {
  // Pass one: lay out the body alone to learn where each section starts.
  const firstPass = await renderPass(document, profile, null);
  // Pass two: same layout, now with a TOC carrying real page numbers.
  const tocPages = profile.includeTableOfContents ? estimateTocPages(document, profile) : 0;
  const shifted = new Map<string, number>();
  for (const [title, page] of firstPass.pageMap) shifted.set(title, page + tocPages);

  const finalPass = await renderPass(document, profile, shifted);
  return finalPass;
}

async function renderPass(
  document: AssembledDocument,
  profile: FormatProfile,
  pageNumbers: Map<string, number> | null,
): Promise<PdfRenderResult> {
  const bodyFont = resolveFont(profile.bodyFontFamily);
  const headingFont = resolveFont(profile.headingFontFamily, "sans-default");

  // A reflowable profile has no page size of its own; render it at a
  // sensible screen-reading size rather than refusing, because an author
  // asking for a PDF of an ebook profile wants something to read.
  const width = profile.pageWidth ?? 6 * 72;
  const height = profile.pageHeight ?? 9 * 72;

  const doc = new PDFDocument({
    size: [width, height],
    margins: {
      top: profile.topMargin,
      bottom: profile.bottomMargin,
      left: profile.insideMargin,
      right: profile.outsideMargin,
    },
    bufferPages: true,
    autoFirstPage: true,
    // Keys are omitted rather than set to undefined. pdfkit calls
    // .valueOf() on every entry in `info` when it derives the file id, so
    // an explicitly-undefined value crashes the render — and a book with
    // no author line on its title page is entirely normal.
    info: {
      Title: document.metadata.title,
      Creator: "PageTurner AI",
      ...(document.metadata.author ? { Author: document.metadata.author } : {}),
      ...(document.metadata.subtitle ? { Subject: document.metadata.subtitle } : {}),
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((resolve) => doc.on("end", () => resolve()));

  const pageMap = new Map<string, number>();

  // --- Title page -------------------------------------------------------
  doc.font(headingFont.pdf.bold).fontSize(profile.bodyFontSize * 2.2);
  doc.moveDown(4);
  doc.text(document.metadata.title, { align: "center" });
  if (document.metadata.subtitle) {
    doc
      .font(headingFont.pdf.regular)
      .fontSize(profile.bodyFontSize * 1.3)
      .moveDown(0.5);
    doc.text(document.metadata.subtitle, { align: "center" });
  }
  if (document.metadata.author) {
    doc
      .font(bodyFont.pdf.regular)
      .fontSize(profile.bodyFontSize * 1.1)
      .moveDown(2);
    doc.text(document.metadata.author, { align: "center" });
  }

  // --- Table of contents ------------------------------------------------
  if (profile.includeTableOfContents && document.toc.length > 0) {
    doc.addPage();
    doc.font(headingFont.pdf.bold).fontSize(profile.bodyFontSize * 1.7);
    doc.text("Contents");
    doc.moveDown(1);
    doc.font(bodyFont.pdf.regular).fontSize(profile.bodyFontSize);

    for (const entry of document.toc) {
      const page = pageNumbers?.get(entry.title);
      const indent = entry.level > 1 ? 18 : 0;
      // Only print a page number once it is known; a wrong number is worse
      // than none, and the first pass genuinely does not know yet.
      doc.text(page ? `${entry.title}` : entry.title, {
        indent,
        continued: Boolean(page),
      });
      if (page) doc.text(`  ${page}`, { align: "right" });
      doc.moveDown(0.25);
    }
  }

  // --- Sections ---------------------------------------------------------
  for (const section of document.sections) {
    if (profile.chapterStartStyle !== "continuous" || section.role !== "chapter") {
      doc.addPage();
    }
    // Record where this section actually begins, for the next pass.
    pageMap.set(tocTitleFor(section), currentPage(doc));

    doc.font(headingFont.pdf.bold).fontSize(profile.bodyFontSize * 1.7);
    doc.text(
      section.role === "chapter" && section.number !== null
        ? `Chapter ${section.number}: ${section.title}`
        : section.title,
      { align: profile.chapterTitleAlignment },
    );
    doc.moveDown(0.75);

    for (const block of section.blocks) {
      renderBlock(doc, block, profile, bodyFont, headingFont);
    }
  }

  // --- Running headers --------------------------------------------------
  // Written in the same buffered pass as page numbers, and skipping the
  // title page for the same reason: a header on it reads as a mistake in
  // a printed proof. The text falls back to the book title, which is what
  // a reader expects a running header to say.
  if (profile.includeRunningHeaders) {
    const headerText = profile.headerStyle?.trim() || document.metadata.title;
    const range = doc.bufferedPageRange();
    for (let i = 1; i < range.count; i += 1) {
      doc.switchToPage(range.start + i);
      doc.font(headingFont.pdf.regular).fontSize(profile.bodyFontSize * 0.8);
      doc.text(headerText, profile.insideMargin, Math.max(18, profile.topMargin - 30), {
        width: width - profile.insideMargin - profile.outsideMargin,
        align: "center",
        lineBreak: false,
      });
    }
  }

  // --- Page numbers -----------------------------------------------------
  if (profile.pageNumberPosition !== "none") {
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      const pageIndex = range.start + i;
      doc.switchToPage(pageIndex);
      // Skip the title page: numbering it is not the convention and looks
      // like a mistake in a printed proof.
      if (i === 0) continue;
      const number = profile.pageNumberStart + i - 1;
      doc.font(bodyFont.pdf.regular).fontSize(profile.bodyFontSize * 0.85);
      doc.text(String(number), profile.insideMargin, height - profile.bottomMargin + 12, {
        width: width - profile.insideMargin - profile.outsideMargin,
        align: pageNumberAlign(profile.pageNumberPosition, i),
        lineBreak: false,
      });
    }
  }

  const pageCount = doc.bufferedPageRange().count;
  doc.end();
  await finished;

  return { buffer: Buffer.concat(chunks), pageCount, pageMap };
}

function renderBlock(
  doc: Doc,
  block: BlockNode,
  profile: FormatProfile,
  bodyFont: FontDefinition,
  headingFont: FontDefinition,
): void {
  switch (block.kind) {
    case "heading": {
      doc.moveDown(0.5);
      doc
        .font(headingFont.pdf.bold)
        .fontSize(profile.bodyFontSize * (block.level === 2 ? 1.3 : 1.1));
      doc.text(plain(block.runs));
      doc.moveDown(0.35);
      break;
    }

    case "paragraph": {
      doc.font(bodyFont.pdf.regular).fontSize(profile.bodyFontSize);
      writeRuns(doc, block.runs, bodyFont, {
        indent: profile.paragraphIndent,
        lineGap: profile.bodyFontSize * (profile.lineHeight - 1),
      });
      if (profile.paragraphSpacing > 0) doc.moveDown(profile.paragraphSpacing / 12);
      break;
    }

    case "quote": {
      doc.font(bodyFont.pdf.italic).fontSize(profile.bodyFontSize);
      doc.text(plain(block.runs), {
        indent: 24,
        lineGap: profile.bodyFontSize * (profile.lineHeight - 1),
      });
      doc.moveDown(0.4);
      break;
    }

    case "list": {
      doc.font(bodyFont.pdf.regular).fontSize(profile.bodyFontSize);
      block.items.forEach((item, index) => {
        const marker = block.ordered ? `${index + 1}.` : "•";
        doc.text(`${marker}  ${plain(item)}`, {
          indent: 18,
          lineGap: profile.bodyFontSize * (profile.lineHeight - 1),
        });
      });
      doc.moveDown(0.4);
      break;
    }

    case "page-break":
      doc.addPage();
      break;
  }
}

/**
 * Write a paragraph, switching fonts for bold and italic runs.
 *
 * pdfkit has no rich-text run model, so emphasis is done by writing each
 * run with `continued: true` and changing the font between them. The last
 * run must end the line, or the next paragraph joins onto this one.
 */
function writeRuns(
  doc: Doc,
  runs: TextRun[],
  font: FontDefinition,
  options: { indent: number; lineGap: number },
): void {
  if (runs.length === 0) return;

  runs.forEach((run, index) => {
    const isLast = index === runs.length - 1;
    const face =
      run.bold && run.italic
        ? font.pdf.boldItalic
        : run.bold
          ? font.pdf.bold
          : run.italic
            ? font.pdf.italic
            : font.pdf.regular;

    doc.font(face).text(run.text, {
      continued: !isLast,
      indent: index === 0 ? options.indent : 0,
      lineGap: options.lineGap,
    });
  });
}

function plain(runs: TextRun[]): string {
  return runs.map((run) => run.text).join("");
}

function tocTitleFor(section: DocumentSection): string {
  return section.role === "chapter" && section.number !== null
    ? `${section.number}. ${section.title}`
    : section.title;
}

function currentPage(doc: Doc): number {
  const range = doc.bufferedPageRange();
  return range.count;
}

/**
 * How many pages the TOC will take, so first-pass numbers can be shifted.
 *
 * An estimate, because the TOC is laid out before the body page count is
 * known. Being generous is safe: an over-estimate leaves a blank line, an
 * under-estimate makes every number in the book wrong.
 */
function estimateTocPages(document: AssembledDocument, profile: FormatProfile): number {
  if (!profile.includeTableOfContents || document.toc.length === 0) return 0;
  const height = profile.pageHeight ?? 9 * 72;
  const usable = height - profile.topMargin - profile.bottomMargin;
  const lineHeight = profile.bodyFontSize * profile.lineHeight * 1.25;
  const perPage = Math.max(1, Math.floor(usable / lineHeight) - 4);
  return Math.ceil(document.toc.length / perPage);
}

function pageNumberAlign(
  position: FormatProfile["pageNumberPosition"],
  pageIndex: number,
): "left" | "center" | "right" {
  if (position === "bottom-center") return "center";
  // "Outside" alternates: right on odd pages, left on even, which is what
  // makes a number sit at the outer edge of a bound book.
  return pageIndex % 2 === 0 ? "right" : "left";
}
