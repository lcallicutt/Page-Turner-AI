# Phase 5 — Manuscript Editing, Formatting, and Export

Turns a written manuscript into a finished file: review, findings,
manuscript-wide editing, front and back matter, formatting, preview, and
validated DOCX and PDF export.

## What exists after this phase

| Route                                        | Purpose                                         |
| -------------------------------------------- | ----------------------------------------------- |
| `/dashboard/projects/[id]/manuscript/review` | The review workspace and next action            |
| `…/manuscript/findings`                      | Every issue found, filtered and acted on        |
| `…/manuscript/edit`                          | Find and replace, plus the book's house style   |
| `…/manuscript/front-matter`                  | Title page, copyright, dedication, and the rest |
| `…/manuscript/back-matter`                   | Bio, resources, next steps, review request      |
| `…/manuscript/formatting`                    | Presets and detailed typography                 |
| `…/manuscript/preview`                       | What the exported book will look like           |
| `…/exports`                                  | Export history and staleness                    |
| `…/exports/new`                              | Choose a format and a mode                      |
| `…/exports/[exportId]`                       | One export, its checks, and its download        |
| `/dashboard/resources/cover-brief`           | The cover brief generator (Resource #2)         |

| Endpoint                               | Purpose                               |
| -------------------------------------- | ------------------------------------- |
| `POST /api/projects/[id]/ai/review`    | `manuscript-review`, `chapter-digest` |
| `GET /api/exports/[exportId]/download` | Streams one owned export file         |

Nine new tables: `manuscript_documents`, `manuscript_findings`,
`manuscript_review_runs`, `front_matter_items`, `back_matter_items`,
`format_profiles`, `export_jobs`, `export_validations`,
`manuscript_style_sheets`, plus new columns on `manuscripts`. Migrations
`0006`, `0007`, `0008`.

Detail lives in its own file per subsystem:

| Document                       | Covers                                          |
| ------------------------------ | ----------------------------------------------- |
| `docs/manuscript-assembly.md`  | The one canonical document every renderer reads |
| `docs/deterministic-checks.md` | The checks that need no AI                      |
| `docs/manuscript-review.md`    | AI review, batching, and coverage honesty       |
| `docs/findings.md`             | The finding lifecycle                           |
| `docs/find-replace.md`         | Manuscript-wide replacement                     |
| `docs/front-back-matter.md`    | Matter templates and the legal boundary         |
| `docs/formatting-profiles.md`  | Presets, trim sizes, and the preview            |
| `docs/exports.md`              | The export pipeline end to end                  |
| `docs/export-validation.md`    | What is checked, before and after               |
| `docs/export-storage.md`       | Where files live and who can fetch them         |
| `docs/cover-brief.md`          | Resource #2                                     |

## The decisions worth knowing

### One assembled document, read by everything

Preview, DOCX, and PDF all consume the output of
`assembleManuscript()`. None of them re-reads the database. That is what
stops the preview from disagreeing with the file an author downloads —
the classic failure of this kind of feature, where what you saw and what
you got came from two different code paths.

The assembled document is **format-neutral**: no fonts, no margins, no
page sizes. A format profile is applied _to_ it by a renderer, so
changing a line height does not mean re-assembling the book.

### A review never claims coverage it did not have

A long book does not fit in one provider request, so reviews run in
batches. The chapters a run covered are recorded **from what was
actually sent**, never from the model's own `chapters_reviewed`. If one
batch fails, the findings from the others are kept, the run is marked
`partial`, and its recorded scope is narrowed to what it genuinely read.

The UI states coverage on every result: "Read 8 of 12 chapters in 2
passes." A review that said "completed" while silently skipping four
chapters would be worse than no review, because the author would stop
looking at those four.

### Only deterministic checks can block an export

`blocking` is absent from the severity enum the model is allowed to
return. A deterministic check found something that is certainly there —
an unresolved `[BRACKET]` placeholder, a malformed chapter. A model
found something it _believes_ is there. However confident it sounds, a
model's opinion must not be able to lock an author out of publishing
their own book.

### Nothing is applied automatically

Findings are advice. There is no field in the review schema that could
carry a rewritten chapter, and `suggested_text` is bounded to a passage.
The one path from a finding into the manuscript is the explicit "apply
this suggestion" button, which replaces exactly the quoted passage after
the server verifies it is still there verbatim — snapshot first, and an
approved chapter returns to draft. See `docs/findings.md`.

Find and replace is the one manuscript-wide write, and it is
preview-then-confirm: the author is shown the exact chapters and
occurrence count, and that list is what gets sent back. A chapter that
gained a match between preview and apply is not swept in.

### The preview renders data, not markup

`components/review/document-preview.tsx` renders from the assembled
document's typed blocks and text runs. Manuscript content reaches the
page as React children, which are escaped.
`dangerouslySetInnerHTML` appears nowhere in it and must not be added.

### An export is draft or final because the author said so

Neither is defaulted. A final export is validated strictly and refuses
to produce a file with unresolved placeholders; a draft warns and
proceeds. "I meant to send that to my editor, not upload it" is not a
recoverable mistake.

### Exporting is not publishing

A written, edited, formatted, successfully exported book reads **85%**,
not 100%. The remaining 15 belongs to publishing preparation and launch,
which are later phases. See `docs/progress-model.md`.

## What Phase 5 deliberately does not do

- No direct KDP submission, ISBN purchase, or Amazon integration.
- No print ordering.
- No plagiarism detection. Nothing here claims to perform one.
- No fact verification. A review can say a claim is unsupported; it
  cannot say a claim is false.
- No legal advice. The copyright and disclaimer templates are generic
  starting points and say so, and nothing registers a copyright.
- No full layout editor. Formatting is a profile, not a canvas.

## Verification

- 592 unit and integration tests, including 11 review-runtime tests
  against real PostgreSQL with the mock provider.
- 40 Playwright flows covering the ten new routes, the download endpoint,
  and the review API.
- Migrations verified twice: a fresh chain from empty, and applied onto a
  database already carrying prior-phase data.
- Generated files verified with tools outside the app: `file(1)`
  identifying a real DOCX and a real PDF, Python `zipfile` walking the
  DOCX parts, and a structural PDF parse confirming the page count and
  the absence of embedded font programs.
