import { createHash } from "node:crypto";

/**
 * Manuscript checksums.
 *
 * The checksum answers one question: *is this assembled document still a
 * faithful representation of the manuscript?* It is therefore computed
 * from the **inputs** — chapter ids, their current version numbers, the
 * enabled matter and its updated-at stamps — and never from rendered
 * output.
 *
 * Computing it from the output would be subtly wrong: two different
 * manuscript states can render identically (whitespace, an unchanged
 * chapter reordered back), and a change that does not alter the rendered
 * bytes still means the snapshot no longer matches what the author has.
 *
 * The inputs are sorted before hashing, so the same manuscript state
 * always produces the same checksum regardless of query ordering.
 */

export interface ChecksumInput {
  /** Chapters as (id, currentVersion). */
  chapters: { id: string; version: number }[];
  /** Enabled matter items as (id, updatedAt ISO string). */
  frontMatter: { id: string; updatedAt: string }[];
  backMatter: { id: string; updatedAt: string }[];
  /** Book title and subtitle, which appear on the title page. */
  title: string;
  subtitle: string | null;
}

export function computeManuscriptChecksum(input: ChecksumInput): string {
  const parts = [
    `title:${input.title}`,
    `subtitle:${input.subtitle ?? ""}`,
    ...input.chapters
      .map((chapter) => `ch:${chapter.id}:${chapter.version}`)
      .sort(),
    ...input.frontMatter.map((item) => `fm:${item.id}:${item.updatedAt}`).sort(),
    ...input.backMatter.map((item) => `bm:${item.id}:${item.updatedAt}`).sort(),
  ];
  return sha256(parts.join("\n"));
}

/** Hash of an exported file's bytes, for post-export integrity checks. */
export function computeFileChecksum(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Short, human-readable prefix for display. Never used for comparison. */
export function shortChecksum(checksum: string): string {
  return checksum.slice(0, 12);
}
