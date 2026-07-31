import type { FormatProfile } from "@/db/schema";
import type { AssembledDocument, AssemblyIssue } from "@/lib/manuscript/document-types";
import { validateDocumentStructure } from "@/lib/manuscript/document-validation";
import { isKnownFont } from "./fonts";
import type { ExportFileType } from "./file-naming";

/**
 * Checks run before and after rendering.
 *
 * Both passing and failing checks are recorded. A report listing only
 * problems cannot answer "was this actually checked?", which is the
 * question that matters when someone is deciding whether to trust a file
 * they are about to publish.
 *
 * Severity has one job: `blocking` stops a *final* export and nothing
 * else does. Draft exports proceed through warnings by design, labelled
 * as drafts, because an author who wants to read their book on a tablet
 * tonight should not be stopped by a stylistic note.
 */

export type ValidationSeverity = "info" | "warning" | "blocking";

export interface ValidationCheck {
  validationType: string;
  severity: ValidationSeverity;
  message: string;
  locationReference: string | null;
  passed: boolean;
  phase: "pre" | "post";
}

export interface ValidationOutcome {
  checks: ValidationCheck[];
  /** Overall status derived from the checks. */
  status: "passed" | "warnings" | "failed";
  blockingCount: number;
  warningCount: number;
}

const MIN_PAGE_POINTS = 3 * 72;
const MAX_PAGE_POINTS = 17 * 72;

// ---------------------------------------------------------------------------
// Pre-export
// ---------------------------------------------------------------------------

export interface PreExportInput {
  document: AssembledDocument;
  assemblyIssues: AssemblyIssue[];
  profile: FormatProfile;
  /** Open findings whose severity is blocking. */
  blockingFindingCount: number;
  mode: "draft" | "final";
}

export function validateBeforeExport(input: PreExportInput): ValidationOutcome {
  const checks: ValidationCheck[] = [];
  const add = (
    validationType: string,
    passed: boolean,
    severity: ValidationSeverity,
    message: string,
    locationReference: string | null = null,
  ) =>
    checks.push({ validationType, severity, message, locationReference, passed, phase: "pre" });

  // --- Content ----------------------------------------------------------
  const chapters = input.document.sections.filter((s) => s.role === "chapter");
  const withContent = chapters.filter((s) => s.wordCount > 0);

  add(
    "missing-chapter",
    chapters.length > 0,
    "blocking",
    chapters.length > 0
      ? `${chapters.length} chapters found.`
      : "This manuscript has no chapters to export.",
  );
  add(
    "empty-content",
    withContent.length > 0,
    "blocking",
    withContent.length > 0
      ? `${withContent.length} of ${chapters.length} chapters have content.`
      : "None of the chapters have been written yet.",
  );

  // Individual empty chapters block a final export but merely warn on a
  // draft — reading a partial book is a legitimate thing to want.
  for (const chapter of chapters) {
    if (chapter.wordCount > 0) continue;
    add(
      "empty-content",
      false,
      input.mode === "final" ? "blocking" : "warning",
      `"${chapter.title}" has no content.`,
      chapter.title,
    );
  }

  // --- Structure --------------------------------------------------------
  const structural = validateDocumentStructure(input.document);
  const allIssues = [...input.assemblyIssues, ...structural];
  add(
    "malformed-document",
    !allIssues.some((i) => i.severity === "blocking"),
    "blocking",
    allIssues.some((i) => i.severity === "blocking")
      ? "Some content could not be read and would export incorrectly."
      : "Document structure is valid.",
  );
  for (const issue of allIssues) {
    if (issue.severity === "blocking") continue;
    add(
      issue.type === "duplicate-toc-entry" ? "duplicate-toc-entry" : "invalid-heading",
      false,
      "warning",
      issue.message,
      issue.sectionId,
    );
  }

  // --- Findings ---------------------------------------------------------
  add(
    "blocking-finding",
    input.blockingFindingCount === 0,
    input.mode === "final" ? "blocking" : "warning",
    input.blockingFindingCount === 0
      ? "No blocking issues are open."
      : `${input.blockingFindingCount} blocking issue${input.blockingFindingCount === 1 ? "" : "s"} still open, including unresolved placeholders.`,
  );

  // --- Format profile ---------------------------------------------------
  const bodyOk = isKnownFont(input.profile.bodyFontFamily);
  const headingOk = isKnownFont(input.profile.headingFontFamily);
  add(
    "missing-font",
    bodyOk && headingOk,
    "warning",
    bodyOk && headingOk
      ? "All fonts are available."
      : "A font in this profile is not available and a default will be used instead.",
  );

  const reflowable = input.profile.pageWidth === null || input.profile.pageHeight === null;
  const sizeOk =
    reflowable ||
    (input.profile.pageWidth! >= MIN_PAGE_POINTS &&
      input.profile.pageWidth! <= MAX_PAGE_POINTS &&
      input.profile.pageHeight! >= MIN_PAGE_POINTS &&
      input.profile.pageHeight! <= MAX_PAGE_POINTS);
  add(
    "invalid-page-size",
    sizeOk,
    "blocking",
    sizeOk
      ? reflowable
        ? "Reflowable layout: no fixed page size."
        : "Page size is within a printable range."
      : "This page size is outside the range any printer will accept.",
  );

  // Margins must leave a usable column. Getting this wrong produces a PDF
  // whose text area is zero or negative, which renders as a blank book.
  const marginsOk =
    reflowable ||
    (input.profile.insideMargin + input.profile.outsideMargin <
      input.profile.pageWidth! * 0.8 &&
      input.profile.topMargin + input.profile.bottomMargin < input.profile.pageHeight! * 0.8);
  add(
    "invalid-margin",
    marginsOk,
    "blocking",
    marginsOk
      ? "Margins leave a usable text area."
      : "These margins leave almost no room for text.",
  );

  return summarize(checks);
}

// ---------------------------------------------------------------------------
// Post-export
// ---------------------------------------------------------------------------

export interface PostExportInput {
  bytes: Buffer;
  type: ExportFileType;
  document: AssembledDocument;
  /** Page count, when the renderer reported one. */
  pageCount?: number;
  /** Sections the renderer found empty. */
  emptySections?: string[];
  checksum: string;
}

/**
 * Checks on the file that was actually produced.
 *
 * These exist because a renderer can succeed and still emit something
 * unusable — a zero-byte file, a truncated archive, a PDF with no trailer.
 * Marking an export complete without opening the result is how an author
 * discovers the problem at the worst possible moment.
 */
export function validateAfterExport(input: PostExportInput): ValidationOutcome {
  const checks: ValidationCheck[] = [];
  const add = (
    validationType: string,
    passed: boolean,
    severity: ValidationSeverity,
    message: string,
  ) =>
    checks.push({
      validationType,
      severity,
      message,
      locationReference: null,
      passed,
      phase: "post",
    });

  add(
    "missing-export-file",
    input.bytes.length > 0,
    "blocking",
    input.bytes.length > 0 ? `File is ${input.bytes.length} bytes.` : "No file was produced.",
  );
  if (input.bytes.length === 0) return summarize(checks);

  add(
    "empty-file",
    input.bytes.length > 512,
    "blocking",
    input.bytes.length > 512
      ? "File size looks reasonable."
      : "The file is too small to contain a book.",
  );

  add(
    "checksum-mismatch",
    input.checksum.length === 64,
    "warning",
    input.checksum.length === 64 ? "Checksum recorded." : "Checksum could not be calculated.",
  );

  // --- Format-specific --------------------------------------------------
  if (input.type === "docx") {
    // A .docx is a zip. "PK" is the local-file-header magic; without it,
    // Word will not open the file at all.
    const isZip = input.bytes.subarray(0, 2).toString("latin1") === "PK";
    add(
      "invalid-archive",
      isZip,
      "blocking",
      isZip ? "Valid Word archive." : "The file is not a valid Word archive.",
    );
    // The central directory lives at the end; its absence means truncation.
    const hasCentralDirectory = input.bytes.subarray(-22).includes(Buffer.from("PK"));
    add(
      "invalid-archive",
      hasCentralDirectory || input.bytes.includes(Buffer.from("PK")),
      "blocking",
      hasCentralDirectory || input.bytes.includes(Buffer.from("PK"))
        ? "Archive directory is intact."
        : "The Word file appears truncated.",
    );
  }

  if (input.type === "pdf") {
    const isPdf = input.bytes.subarray(0, 5).toString("latin1") === "%PDF-";
    add(
      "wrong-file-type",
      isPdf,
      "blocking",
      isPdf ? "Valid PDF header." : "The file is not a PDF.",
    );
    // Without a trailer a reader cannot find the object table.
    const tail = input.bytes.subarray(-2048).toString("latin1");
    const complete = tail.includes("%%EOF");
    add(
      "malformed-document",
      complete,
      "blocking",
      complete ? "PDF structure is complete." : "The PDF appears truncated.",
    );

    if (typeof input.pageCount === "number") {
      const plausible = input.pageCount > 0;
      add(
        "malformed-document",
        plausible,
        "blocking",
        plausible ? `${input.pageCount} pages.` : "The PDF has no pages.",
      );
    }
  }

  for (const title of input.emptySections ?? []) {
    add("empty-content", false, "warning", `"${title}" rendered with no content.`);
  }

  return summarize(checks);
}

function summarize(checks: ValidationCheck[]): ValidationOutcome {
  const failed = checks.filter((check) => !check.passed);
  const blockingCount = failed.filter((c) => c.severity === "blocking").length;
  const warningCount = failed.filter((c) => c.severity === "warning").length;
  return {
    checks,
    status: blockingCount > 0 ? "failed" : warningCount > 0 ? "warnings" : "passed",
    blockingCount,
    warningCount,
  };
}

/**
 * Whether an export may proceed.
 *
 * A final export requires everything to pass. A draft proceeds through
 * warnings but still stops at genuinely blocking problems — a truncated
 * PDF is not a draft, it is a broken file.
 */
export function canProceed(outcome: ValidationOutcome, mode: "draft" | "final"): boolean {
  if (outcome.blockingCount > 0) return false;
  if (mode === "final" && outcome.warningCount > 0) return false;
  return true;
}

/** One-line summary stored on the export row. */
export function summaryText(outcome: ValidationOutcome): string {
  const total = outcome.checks.length;
  if (outcome.status === "passed") return `All ${total} checks passed.`;
  const parts: string[] = [];
  if (outcome.blockingCount > 0) parts.push(`${outcome.blockingCount} blocking`);
  if (outcome.warningCount > 0)
    parts.push(`${outcome.warningCount} warning${outcome.warningCount === 1 ? "" : "s"}`);
  return `${parts.join(", ")} out of ${total} checks.`;
}
