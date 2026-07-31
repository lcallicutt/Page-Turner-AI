import "server-only";
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  LevelFormat,
  PageBreak,
  PageNumber,
  Packer,
  Paragraph,
  TableOfContents,
  TextRun as DocxTextRun,
  convertInchesToTwip,
} from "docx";
import type { FormatProfile } from "@/db/schema";
import type {
  AssembledDocument,
  BlockNode,
  DocumentSection,
} from "@/lib/manuscript/document-types";
import { resolveFont } from "../fonts";

/**
 * Render the assembled manuscript to a .docx file.
 *
 * Two properties matter more than anything visual:
 *
 * 1. **The output stays editable.** Real paragraphs, real runs, real Word
 *    heading styles — nothing is flattened to an image or a text box. An
 *    author who exports a DOCX will open it in Word and keep working, and
 *    a file that fights them is worse than no file.
 * 2. **Headings use semantic styles**, not hand-set font sizes. That is
 *    what makes Word's navigation pane work, what makes the table of
 *    contents field update, and what makes the document readable to a
 *    screen reader.
 *
 * The TOC is a real Word field rather than a typed list, so page numbers
 * are correct after the author edits — a typed list would be wrong the
 * moment they added a sentence.
 */

/** Word measures in half-points; our profile is in points. */
const halfPoints = (points: number) => Math.round(points * 2);
/** Word measures spacing in twentieths of a point. */
const twips = (points: number) => Math.round(points * 20);

export interface DocxRenderResult {
  buffer: Buffer;
  /** Sections that produced no content, for post-render validation. */
  emptySections: string[];
}

export async function renderDocx(
  document: AssembledDocument,
  profile: FormatProfile,
): Promise<DocxRenderResult> {
  const bodyFont = resolveFont(profile.bodyFontFamily);
  const headingFont = resolveFont(profile.headingFontFamily, "sans-default");
  const emptySections: string[] = [];

  // TableOfContents is a section child but not a Paragraph, so the array
  // holds both rather than being narrowed to one.
  const children: (Paragraph | TableOfContents)[] = [];

  // --- Title page -------------------------------------------------------
  children.push(
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { before: twips(120), after: twips(24) },
      children: [new DocxTextRun({ text: document.metadata.title })],
    }),
  );
  if (document.metadata.subtitle) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        alignment: AlignmentType.CENTER,
        spacing: { after: twips(48) },
        children: [new DocxTextRun({ text: document.metadata.subtitle })],
      }),
    );
  }
  if (document.metadata.author) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new DocxTextRun({ text: document.metadata.author, size: halfPoints(13) })],
      }),
    );
  }
  children.push(new Paragraph({ children: [new PageBreak()] }));

  // --- Table of contents ------------------------------------------------
  if (profile.includeTableOfContents) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new DocxTextRun({ text: "Contents" })],
      }),
      // A field, not a typed list: Word recalculates it, so it stays right
      // after the author edits the manuscript.
      new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" }),
      new Paragraph({ children: [new PageBreak()] }),
    );
  }

  // --- Sections ---------------------------------------------------------
  for (const [index, section] of document.sections.entries()) {
    const rendered = renderSection(section, profile, bodyFont.docx);
    if (rendered.length === 0) emptySections.push(section.title);

    // A chapter opening on a new page is the convention; the first section
    // does not need a break because the TOC already ended with one.
    if (index > 0 && profile.chapterStartStyle !== "continuous") {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: alignmentFor(profile.chapterTitleAlignment),
        spacing: { after: twips(18) },
        children: [
          new DocxTextRun({
            text:
              section.role === "chapter" && section.number !== null
                ? `Chapter ${section.number}: ${section.title}`
                : section.title,
          }),
        ],
      }),
    );
    children.push(...rendered);
  }

  const doc = new Document({
    creator: document.metadata.author ?? "PageTurner AI",
    title: document.metadata.title,
    description: document.metadata.subtitle ?? undefined,
    styles: {
      default: {
        document: {
          run: { font: bodyFont.docx, size: halfPoints(profile.bodyFontSize) },
          paragraph: {
            spacing: {
              line: Math.round(profile.lineHeight * 240),
              after: twips(profile.paragraphSpacing),
            },
          },
        },
        // Heading styles are what drive the navigation pane and the TOC
        // field. Setting sizes on ordinary paragraphs instead would look
        // identical and navigate not at all.
        title: {
          run: {
            font: headingFont.docx,
            size: halfPoints(profile.bodyFontSize * 2.2),
            bold: true,
          },
        },
        heading1: {
          run: {
            font: headingFont.docx,
            size: halfPoints(profile.bodyFontSize * 1.7),
            bold: true,
          },
          paragraph: { spacing: { before: twips(24), after: twips(12) } },
        },
        heading2: {
          run: {
            font: headingFont.docx,
            size: halfPoints(profile.bodyFontSize * 1.3),
            bold: true,
          },
          paragraph: { spacing: { before: twips(18), after: twips(8) } },
        },
        heading3: {
          run: {
            font: headingFont.docx,
            size: halfPoints(profile.bodyFontSize * 1.1),
            bold: true,
          },
          paragraph: { spacing: { before: twips(14), after: twips(6) } },
        },
      },
      paragraphStyles: [
        {
          id: "Quote",
          name: "Quote",
          basedOn: "Normal",
          quickFormat: true,
          run: { italics: true },
          paragraph: {
            indent: { left: convertInchesToTwip(0.4) },
            spacing: { before: twips(8), after: twips(8) },
          },
        },
      ],
    },
    numbering: {
      config: [
        {
          reference: "ordered-list",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.START,
              style: {
                paragraph: {
                  indent: {
                    left: convertInchesToTwip(0.5),
                    hanging: convertInchesToTwip(0.25),
                  },
                },
              },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          // Word's own first-page distinction: the title page gets neither
          // the running header nor a page number, matching the PDF
          // renderer's convention of leaving it clean.
          titlePage: true,
          page: {
            size:
              profile.pageWidth && profile.pageHeight
                ? {
                    width: Math.round(profile.pageWidth * 20),
                    height: Math.round(profile.pageHeight * 20),
                  }
                : undefined,
            margin: {
              top: twips(profile.topMargin),
              bottom: twips(profile.bottomMargin),
              left: twips(profile.insideMargin),
              right: twips(profile.outsideMargin),
            },
          },
        },
        headers: profile.includeRunningHeaders
          ? {
              default: new Header({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new DocxTextRun({
                        text: profile.headerStyle?.trim() || document.metadata.title,
                        size: Math.round(profile.bodyFontSize * 2 * 0.8),
                      }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        footers:
          profile.pageNumberPosition === "none"
            ? undefined
            : {
                default: new Footer({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new DocxTextRun({ children: [PageNumber.CURRENT] })],
                    }),
                  ],
                }),
              },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return { buffer: Buffer.from(buffer), emptySections };
}

function renderSection(
  section: DocumentSection,
  profile: FormatProfile,
  bodyFont: string,
): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  for (const block of section.blocks) {
    paragraphs.push(...renderBlock(block, profile, bodyFont));
  }
  return paragraphs;
}

function renderBlock(block: BlockNode, profile: FormatProfile, bodyFont: string): Paragraph[] {
  switch (block.kind) {
    case "heading":
      return [
        new Paragraph({
          heading: block.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
          children: block.runs.map((run) => toRun(run, bodyFont)),
        }),
      ];

    case "paragraph":
      return [
        new Paragraph({
          indent:
            profile.paragraphIndent > 0
              ? { firstLine: twips(profile.paragraphIndent) }
              : undefined,
          // Widow/orphan control is a Word setting, not something we can
          // emulate; when the author asked for it we ask Word for it.
          keepLines: profile.widowOrphanControl,
          children: block.runs.map((run) => toRun(run, bodyFont)),
        }),
      ];

    case "quote":
      return [
        new Paragraph({
          style: "Quote",
          children: block.runs.map((run) => toRun(run, bodyFont)),
        }),
      ];

    case "list":
      return block.items.map(
        (item) =>
          new Paragraph({
            ...(block.ordered
              ? { numbering: { reference: "ordered-list", level: 0 } }
              : { bullet: { level: 0 } }),
            children: item.map((run) => toRun(run, bodyFont)),
          }),
      );

    case "page-break":
      return [new Paragraph({ children: [new PageBreak()] })];
  }
}

function toRun(
  run: { text: string; bold?: boolean; italic?: boolean },
  font: string,
): DocxTextRun {
  return new DocxTextRun({
    text: run.text,
    bold: run.bold,
    italics: run.italic,
    font,
  });
}

function alignmentFor(alignment: FormatProfile["chapterTitleAlignment"]) {
  switch (alignment) {
    case "center":
      return AlignmentType.CENTER;
    case "right":
      return AlignmentType.RIGHT;
    default:
      return AlignmentType.LEFT;
  }
}
