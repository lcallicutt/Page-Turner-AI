/**
 * Fonts the exporters may use.
 *
 * The constraint that shapes this list: a font must be available *at
 * render time on the server*, not on the author's machine. A profile
 * naming a font installed only on someone's laptop would preview one way
 * and export another — or fail outright.
 *
 * So the list is limited to the 14 PDF base fonts, which every PDF reader
 * is required to support and which pdfkit ships without embedding, plus
 * their standard DOCX equivalents. No font files are shipped, none are
 * downloaded at render time, and nothing here needs a licence beyond what
 * the PDF specification already grants.
 *
 * The trade-off is real and worth stating: authors cannot use a
 * distinctive display face for chapter openings. That is a deliberate
 * choice in favour of exports that always work over exports that
 * sometimes look nicer.
 */

export interface FontDefinition {
  key: string;
  label: string;
  /** What the author sees described in the UI. */
  description: string;
  /** pdfkit's built-in name for each style. */
  pdf: { regular: string; bold: string; italic: string; boldItalic: string };
  /** The DOCX font name. Word substitutes a metric-compatible face if absent. */
  docx: string;
  /** CSS stack for the browser preview, closest first. */
  css: string;
  serif: boolean;
}

export const AVAILABLE_FONTS: FontDefinition[] = [
  {
    key: "serif-default",
    label: "Times",
    description: "A classic book serif. Comfortable for long reading and familiar to readers.",
    pdf: {
      regular: "Times-Roman",
      bold: "Times-Bold",
      italic: "Times-Italic",
      boldItalic: "Times-BoldItalic",
    },
    docx: "Times New Roman",
    css: '"Times New Roman", Times, serif',
    serif: true,
  },
  {
    key: "sans-default",
    label: "Helvetica",
    description: "A clean sans-serif. Reads well on screens and suits headings.",
    pdf: {
      regular: "Helvetica",
      bold: "Helvetica-Bold",
      italic: "Helvetica-Oblique",
      boldItalic: "Helvetica-BoldOblique",
    },
    docx: "Arial",
    css: "Helvetica, Arial, sans-serif",
    serif: false,
  },
  {
    key: "mono-default",
    label: "Courier",
    description: "A monospaced face. Useful for code or worksheet lines, not for body text.",
    pdf: {
      regular: "Courier",
      bold: "Courier-Bold",
      italic: "Courier-Oblique",
      boldItalic: "Courier-BoldOblique",
    },
    docx: "Courier New",
    css: '"Courier New", Courier, monospace',
    serif: false,
  },
];

export const DEFAULT_BODY_FONT = "serif-default";
export const DEFAULT_HEADING_FONT = "sans-default";

/**
 * Resolve a font key, falling back rather than failing.
 *
 * A profile can outlive a font list — a key removed in a later release
 * would otherwise break every export that referenced it. Falling back to
 * the default produces a slightly different-looking book; throwing
 * produces no book at all.
 */
export function resolveFont(
  key: string | null | undefined,
  fallback = DEFAULT_BODY_FONT,
): FontDefinition {
  return (
    AVAILABLE_FONTS.find((font) => font.key === key) ??
    AVAILABLE_FONTS.find((font) => font.key === fallback) ??
    AVAILABLE_FONTS[0]
  );
}

/** Whether a key names a font we can actually render. Used by validation. */
export function isKnownFont(key: string | null | undefined): boolean {
  return AVAILABLE_FONTS.some((font) => font.key === key);
}
