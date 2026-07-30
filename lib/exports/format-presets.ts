import type { NewFormatProfile } from "@/db/schema";

/**
 * Starting points for formatting.
 *
 * Presets exist because the difference between an ebook and a print
 * interior is not a matter of taste — a reflowable ebook has no pages, so
 * margins, page numbers, and running headers are meaningless in it, while
 * a print interior needs a wider inside margin because binding swallows
 * the inner edge. An author choosing between "Clean Ebook" and "Standard
 * Print Draft" is making that decision without having to know it.
 */

export type PresetKey =
  | "clean-ebook"
  | "professional-guide"
  | "workbook"
  | "minimal-nonfiction"
  | "standard-print-draft";

export interface FormatPreset {
  key: PresetKey;
  name: string;
  description: string;
  /** Which output this is designed for, shown prominently in the UI. */
  intendedFor: "ebook" | "print";
  settings: Omit<
    NewFormatProfile,
    "id" | "userId" | "projectId" | "profileName" | "createdAt" | "updatedAt"
  >;
}

/** Points per inch, the unit every measurement here uses. */
const PT = 72;

export const FORMAT_PRESETS: FormatPreset[] = [
  {
    key: "clean-ebook",
    name: "Clean Ebook",
    description:
      "Reflowable, with a linked table of contents and no fixed page layout. The reader's device decides where pages break, so margins and page numbers do not apply.",
    intendedFor: "ebook",
    settings: {
      presetKey: "clean-ebook",
      trimSize: "ebook-reflowable",
      pageWidth: null,
      pageHeight: null,
      topMargin: 36,
      bottomMargin: 36,
      insideMargin: 36,
      outsideMargin: 36,
      bodyFontFamily: "serif-default",
      headingFontFamily: "sans-default",
      bodyFontSize: 12,
      lineHeight: 1.5,
      // Ebooks separate paragraphs with space rather than an indent: an
      // indent at an arbitrary reflow point looks like a mistake.
      paragraphSpacing: 8,
      paragraphIndent: 0,
      chapterStartStyle: "new-page",
      chapterTitleAlignment: "left",
      pageNumberPosition: "none",
      pageNumberStart: 1,
      headerStyle: null,
      footerStyle: null,
      widowOrphanControl: false,
      includeRunningHeaders: false,
      includeTableOfContents: true,
      includeHyperlinks: true,
      isDefault: false,
    },
  },
  {
    key: "professional-guide",
    name: "Professional Guide",
    description:
      "Clear typography and heading hierarchy for business and how-to books. Works as both an ebook and a 6×9 print interior.",
    intendedFor: "print",
    settings: {
      presetKey: "professional-guide",
      trimSize: "6x9",
      pageWidth: 6 * PT,
      pageHeight: 9 * PT,
      topMargin: 54,
      bottomMargin: 54,
      insideMargin: 72,
      outsideMargin: 54,
      bodyFontFamily: "serif-default",
      headingFontFamily: "sans-default",
      bodyFontSize: 11,
      lineHeight: 1.45,
      paragraphSpacing: 4,
      paragraphIndent: 18,
      chapterStartStyle: "new-page",
      chapterTitleAlignment: "left",
      pageNumberPosition: "bottom-center",
      pageNumberStart: 1,
      headerStyle: null,
      footerStyle: null,
      widowOrphanControl: true,
      includeRunningHeaders: true,
      includeTableOfContents: true,
      includeHyperlinks: true,
      isDefault: true,
    },
  },
  {
    key: "workbook",
    name: "Workbook",
    description:
      "Generous spacing for exercises and written responses, on a larger page. Designed to be printed and written in.",
    intendedFor: "print",
    settings: {
      presetKey: "workbook",
      trimSize: "8.5x11",
      pageWidth: 8.5 * PT,
      pageHeight: 11 * PT,
      topMargin: 72,
      bottomMargin: 72,
      insideMargin: 90,
      outsideMargin: 72,
      bodyFontFamily: "sans-default",
      headingFontFamily: "sans-default",
      bodyFontSize: 12,
      lineHeight: 1.7,
      paragraphSpacing: 10,
      paragraphIndent: 0,
      chapterStartStyle: "new-page",
      chapterTitleAlignment: "left",
      pageNumberPosition: "bottom-center",
      pageNumberStart: 1,
      headerStyle: null,
      footerStyle: null,
      widowOrphanControl: true,
      includeRunningHeaders: false,
      includeTableOfContents: true,
      includeHyperlinks: true,
      isDefault: false,
    },
  },
  {
    key: "minimal-nonfiction",
    name: "Minimal Nonfiction",
    description: "Restrained typography and simple chapter openings. Nothing decorative.",
    intendedFor: "print",
    settings: {
      presetKey: "minimal-nonfiction",
      trimSize: "5.5x8.5",
      pageWidth: 5.5 * PT,
      pageHeight: 8.5 * PT,
      topMargin: 54,
      bottomMargin: 54,
      insideMargin: 63,
      outsideMargin: 45,
      bodyFontFamily: "serif-default",
      headingFontFamily: "serif-default",
      bodyFontSize: 10.5,
      lineHeight: 1.4,
      paragraphSpacing: 0,
      paragraphIndent: 14,
      chapterStartStyle: "new-page",
      chapterTitleAlignment: "center",
      pageNumberPosition: "bottom-center",
      pageNumberStart: 1,
      headerStyle: null,
      footerStyle: null,
      widowOrphanControl: true,
      includeRunningHeaders: false,
      includeTableOfContents: true,
      includeHyperlinks: false,
      isDefault: false,
    },
  },
  {
    key: "standard-print-draft",
    name: "Standard Print Draft",
    description:
      "A conventional 6×9 print interior with running headers and page numbers. A sensible starting point for a print proof.",
    intendedFor: "print",
    settings: {
      presetKey: "standard-print-draft",
      trimSize: "6x9",
      pageWidth: 6 * PT,
      pageHeight: 9 * PT,
      topMargin: 72,
      bottomMargin: 72,
      // Wider on the binding edge: the gutter eats roughly a quarter inch
      // on a perfect-bound book, and text set to the same margin on both
      // sides reads as crowded once it is bound.
      insideMargin: 90,
      outsideMargin: 72,
      bodyFontFamily: "serif-default",
      headingFontFamily: "serif-default",
      bodyFontSize: 11,
      lineHeight: 1.5,
      paragraphSpacing: 0,
      paragraphIndent: 18,
      chapterStartStyle: "new-right-page",
      chapterTitleAlignment: "center",
      pageNumberPosition: "bottom-outside",
      pageNumberStart: 1,
      headerStyle: null,
      footerStyle: null,
      widowOrphanControl: true,
      includeRunningHeaders: true,
      includeTableOfContents: true,
      includeHyperlinks: false,
      isDefault: false,
    },
  },
];

export function findPreset(key: string | null | undefined): FormatPreset | null {
  return FORMAT_PRESETS.find((preset) => preset.key === key) ?? null;
}

/** The profile used when an author has not configured one. */
export function defaultPresetSettings(): FormatPreset["settings"] {
  return (
    FORMAT_PRESETS.find((preset) => preset.settings.isDefault) ?? FORMAT_PRESETS[1]
  ).settings;
}
