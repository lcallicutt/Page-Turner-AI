/**
 * Safe filenames for generated exports.
 *
 * A filename derived from a book title is user-controlled input that ends
 * up on a filesystem, in a `Content-Disposition` header, and in a storage
 * key. Each of those has its own way of going wrong, so the sanitizer is
 * deliberately aggressive: an allow-list of lowercase letters, digits, and
 * hyphens, and nothing else survives.
 *
 * That rules out path traversal (`../`), absolute paths, Windows reserved
 * names, header injection via CR/LF, and null bytes — not by checking for
 * each one, but by permitting so little that none of them can be spelled.
 */

/** Long enough to stay recognizable, short enough for every filesystem. */
const MAX_SLUG_LENGTH = 60;

const EXTENSIONS = {
  docx: "docx",
  pdf: "pdf",
  "manuscript-preview": "html",
  "plain-text": "txt",
  markdown: "md",
} as const;

export type ExportFileType = keyof typeof EXTENSIONS;

/**
 * Windows refuses to create files with these names, in any case and with
 * any extension. A book legitimately called "Aux" would otherwise produce
 * a download the reader's machine rejects.
 */
const RESERVED_NAMES = new Set([
  "con",
  "prn",
  "aux",
  "nul",
  "com1",
  "com2",
  "com3",
  "com4",
  "com5",
  "com6",
  "com7",
  "com8",
  "com9",
  "lpt1",
  "lpt2",
  "lpt3",
  "lpt4",
  "lpt5",
  "lpt6",
  "lpt7",
  "lpt8",
  "lpt9",
]);

/**
 * Turn a book title into a filename-safe slug.
 *
 * Accented characters are folded to their base letters rather than
 * dropped, so "Café Résumé" becomes "cafe-resume" instead of "caf-rsum".
 */
export function slugifyTitle(title: string | null | undefined): string {
  const base = (title ?? "")
    .normalize("NFKD")
    // Strip combining marks left behind by the decomposition above.
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    // Apostrophes are dropped, not turned into separators: "Manager's"
    // should read "managers", not "manager-s".
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");

  if (!base) return "manuscript";
  if (RESERVED_NAMES.has(base)) return `${base}-book`;
  return base;
}

export interface FileNameParts {
  title: string | null | undefined;
  type: ExportFileType;
  /** Manuscript version or export sequence number. */
  version?: number | null;
  /** Defaults to today. Passed in so tests are deterministic. */
  date?: Date;
  /** Marks a draft in the filename itself, not only in the UI. */
  isDraft?: boolean;
}

/**
 * Build the name the author downloads.
 *
 * Shape: `my-book-title-v3-draft-2026-07-30.docx`
 *
 * No database id appears anywhere. An id in a filename leaks internal
 * structure into something the author will email, upload, and store,
 * for no benefit — the export row already knows which file it owns.
 */
export function buildExportFileName(parts: FileNameParts): string {
  const slug = slugifyTitle(parts.title);
  const date = parts.date ?? new Date();
  const stamp = date.toISOString().slice(0, 10);

  const segments = [slug];
  if (typeof parts.version === "number" && parts.version > 0) {
    segments.push(`v${parts.version}`);
  }
  if (parts.isDraft) segments.push("draft");
  segments.push(stamp);

  return `${segments.join("-")}.${EXTENSIONS[parts.type]}`;
}

/**
 * The storage key a file lives under.
 *
 * Namespaced by user and export id so two authors cannot collide and one
 * cannot guess another's path. The export id is fine *here* — a storage
 * key is never shown to anyone — while the download filename stays clean.
 */
export function buildStorageKey(userId: string, exportId: string, fileName: string): string {
  // Both ids come from the database, but they are still normalized: a key
  // is a path, and paths are exactly where an unexpected character hurts.
  const safeUser = userId.replace(/[^a-zA-Z0-9-]/g, "");
  const safeExport = exportId.replace(/[^a-zA-Z0-9-]/g, "");
  // The filename keeps its dot for the extension, so stripping separators
  // alone would turn "../../passwd" into "....passwd". Collapsing runs of
  // dots leaves "book.docx" intact while making ".." unspellable.
  const safeName = fileName.replace(/[^a-zA-Z0-9.-]/g, "").replace(/\.{2,}/g, ".");
  return `exports/${safeUser}/${safeExport}/${safeName}`;
}

/** The value for a `Content-Disposition` header, quoted and escaped. */
export function contentDisposition(fileName: string): string {
  // The name is already restricted to [a-z0-9.-], so nothing here can
  // introduce a quote or a newline. Quoting anyway costs nothing and
  // means a future change to the slug rules cannot silently open a hole.
  const safe = fileName.replace(/["\\\r\n]/g, "");
  return `attachment; filename="${safe}"`;
}

export function mimeTypeFor(type: ExportFileType): string {
  switch (type) {
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "pdf":
      return "application/pdf";
    case "manuscript-preview":
      return "text/html; charset=utf-8";
    case "markdown":
      return "text/markdown; charset=utf-8";
    case "plain-text":
      return "text/plain; charset=utf-8";
  }
}
