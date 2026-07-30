# Exports

`lib/exports/export-service.ts` turns a manuscript into a DOCX or a PDF.

## The order of operations

`runExport` does these in this order, and the order is the design:

1. **Ownership.** Project and manuscript resolved with the owner's id in
   the WHERE clause.
2. **Assemble.** One canonical document (`docs/manuscript-assembly.md`).
3. **Snapshot.** The assembled structure is stored in
   `manuscript_documents`, so the file's provenance survives later edits.
4. **Job row.** `export_jobs` row created, `processing`.
5. **Pre-validate.** Checks against the document and the profile. A
   `final` export stops here if anything blocking failed —
   _before_ rendering, so a doomed export costs nothing.
6. **Render.** DOCX or PDF, in memory.
7. **Post-validate.** Checks against the bytes that now exist.
8. **Store.** Written to blob storage or the local directory.
9. **Complete.** Row finalized with file name, size, checksum, and the
   manuscript checksum it came from.

A failure at any step leaves the row `failed` with a safe message. Nothing
partially written is ever marked complete.

## Draft or final — never defaulted

`startExportSchema` requires `mode`. There is no default.

- **Draft**: for reading, reviewing, or sending to someone. Problems are
  reported, not blocked.
- **Final**: for publishing. Unresolved placeholders and structural
  problems stop the export and the specific failed checks are shown.

"I meant to send that to my editor, not upload it" is not a recoverable
mistake, so the product does not guess.

## DOCX

`lib/exports/renderers/docx-renderer.ts`, built on `docx`.

Headings use semantic `HeadingLevel` values rather than styled
paragraphs, so Word's navigation pane, and any converter downstream,
sees a real document outline. The table of contents is a real
`TableOfContents` field, which Word populates with live page numbers —
not a static list that goes stale the moment anything moves.

## PDF

`lib/exports/renderers/pdf-renderer.ts`, built on `pdfkit`.

Two passes: the first lays out the body and records where each section
started; the second writes the front matter and the table of contents
with the page numbers the first pass learned. A single-pass TOC would
either have no page numbers or wrong ones.

Only the base-14 fonts are used, so nothing is embedded. That keeps files
small and avoids shipping font programs the product has no licence to
redistribute. A structural parse of a generated file confirms there is no
`/FontFile` in it.

`info` keys are spread conditionally:

```ts
info: {
  Title: document.metadata.title,
  Creator: "PageTurner AI",
  ...(document.metadata.author ? { Author: document.metadata.author } : {}),
  ...
}
```

`pdfkit` calls `.valueOf()` on every info value while generating the file
id, so an explicit `Author: undefined` crashes the render. A manuscript
with no title-page "by" line has no author, and that is normal.

## Regenerating

`regenerateExportAction` creates a **new row and a new file** with the
original's settings, against the current manuscript. The original stays
downloadable: an author who emailed a PDF to a proofreader must still be
able to fetch the exact file that person is reading.

## Deleting

`deleteExport` removes the file and sets `file_deleted`, keeping the row.
History still shows the export happened and what it checked. The
manuscript is never touched — deleting a file is not deleting a book.

A deleted export still counts as "exported" for progress. The author did
successfully export; they simply cleaned up afterwards.

## Staleness

Each row copies the manuscript checksum it was built from. Comparing it
to the current checksum answers "is this file still my book?" — the
question that matters most just before someone uploads one. The export
list and the export detail page both say so plainly, and neither treats a
stale file as broken.

## Progress

A completed export contributes 10% of the editing stage, and the editing
stage is 10 of the project's 100 points. A written, edited, formatted,
exported book reads **85**. Exporting a file is not publishing a book.
