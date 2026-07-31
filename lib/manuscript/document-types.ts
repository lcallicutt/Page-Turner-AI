/**
 * The canonical assembled manuscript.
 *
 * This is the one shape every consumer reads: the review workspace, the
 * preview, the DOCX renderer, and the PDF renderer. It is deliberately
 * **format-neutral** — there is no font, no margin, no page size anywhere
 * in it. Those belong to a format profile, which a renderer applies *to*
 * this structure. Putting them here would mean re-assembling the whole
 * manuscript every time someone nudged a line height.
 *
 * It is also deliberately small. Ten block types cover everything the
 * chapter editor can produce, which keeps every renderer's switch
 * statement exhaustive and lets TypeScript catch a missing case.
 */

/** A run of text with optional emphasis. The leaf of the whole structure. */
export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  /** Present only on link runs; always an absolute http(s) URL. */
  href?: string;
}

export type BlockNode =
  | { kind: "heading"; level: 1 | 2 | 3; runs: TextRun[]; id: string }
  | { kind: "paragraph"; runs: TextRun[] }
  | { kind: "quote"; runs: TextRun[] }
  | { kind: "list"; ordered: boolean; items: TextRun[][] }
  | { kind: "page-break" };

/** Where a section came from, which changes how renderers treat it. */
export type SectionRole = "front-matter" | "chapter" | "back-matter";

export interface DocumentSection {
  /** Stable within a document; used for TOC links and finding locations. */
  id: string;
  role: SectionRole;
  /** e.g. "copyright", "chapter", "author-bio". */
  itemType: string;
  title: string;
  /** Chapter number for chapters; null for matter. */
  number: number | null;
  blocks: BlockNode[];
  wordCount: number;
  includeInToc: boolean;
  /** The row this came from, so a finding can link back to it. */
  sourceId: string | null;
  /** Chapter version this was assembled from, for provenance. */
  sourceVersion: number | null;
}

export interface TocEntry {
  id: string;
  title: string;
  level: number;
  role: SectionRole;
  /** Filled in by paginating renderers only; null for reflowable output. */
  pageNumber: number | null;
}

export interface DocumentMetadata {
  title: string;
  subtitle: string | null;
  author: string | null;
  /** ISO date the snapshot was assembled. */
  generatedAt: string;
  /** Which manuscript state this represents. */
  checksum: string;
}

export interface AssembledDocument {
  /** Bumped when the structure changes shape, so old snapshots stay readable. */
  schemaVersion: 1;
  metadata: DocumentMetadata;
  sections: DocumentSection[];
  toc: TocEntry[];
  wordCount: number;
}

/**
 * A problem found while assembling. Assembly never throws on bad content:
 * it records what is wrong and carries on, because a manuscript with one
 * malformed chapter should still be reviewable.
 */
export interface AssemblyIssue {
  type:
    | "missing-chapter-version"
    | "empty-chapter"
    | "malformed-content"
    | "empty-matter-item"
    | "duplicate-heading"
    | "duplicate-toc-entry";
  severity: "info" | "warning" | "blocking";
  message: string;
  sectionId: string | null;
  sourceId: string | null;
}

export interface AssemblyResult {
  document: AssembledDocument;
  issues: AssemblyIssue[];
  plainText: string;
}
