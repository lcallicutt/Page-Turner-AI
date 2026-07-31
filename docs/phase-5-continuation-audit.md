# Phase 5 Continuation Audit

Reconciles the Phase 5 specification against the actual state of
`feature/phase-5-edit-format-export` at the start of the continuation
session, and records what that session then closed.

## State found

The continuation prompt described the branch as it stood five commits in
(~40% complete, 469 tests). The branch actually carried **thirteen
commits** — the intervening session had completed the UI routes, the AI
review runtime, the export pipeline wiring, dashboards, Resource #2,
tests, and documentation. This audit therefore reconciles against the
thirteen-commit state rather than re-planning work that already exists.

Baseline re-run before any edit, all green:

| Check                                        | Result                         |
| -------------------------------------------- | ------------------------------ |
| `npm run typecheck`                          | clean                          |
| `npm run lint`                               | clean                          |
| `npm run build`                              | compiled                       |
| `npm test` (real PostgreSQL)                 | 592 passed, 0 skipped          |
| `npm run test:e2e`                           | 70 passed, 29 credential-gated |
| Fresh migration chain                        | 30 tables                      |
| Phase 1–4 chain (21 tables) + data → migrate | 30 tables, data intact         |

The upgrade test was rebuilt honestly: a fresh database was migrated to
the Phase-4 chain using a `develop` worktree, seeded with rows, then
upgraded with this branch's migrations. (The pre-existing `ptai_p4`
database turned out to be schema-pushed with no migration journal, so it
could not test the upgrade path.)

## Completed requirements

Verified present and tested — **reuse, do not rebuild**:

- Migrations `0006`–`0008`; nine tables plus `manuscripts` columns.
- Canonical assembly (`lib/manuscript/assemble-manuscript.ts`) and its
  consumers: preview, DOCX, PDF, checks, review.
- Deterministic checks with narrow placeholder patterns.
- AI review runtime: ten prompts, token batching, digests, coverage
  honesty (`chapterScope` from what was sent; `partial` on batch
  failure), findings filtered against the manuscript text.
- DOCX and PDF renderers, independently verified files.
- Export pipeline: pre/post validation, draft/final modes, private
  Vercel Blob + guarded local storage, authenticated streaming download,
  history, staleness, regenerate, delete.
- Findings list with filters; matter builders with keyboard reordering;
  style sheet; formatting presets + detail form; preview; find/replace
  (chapters); dashboards and the 8-flag editing progress model;
  Resource #2 as a deterministic cover brief.
- 592 unit/integration tests; 40 hermetic Playwright flows; 26 docs.

## Gaps found, closed in this continuation

| Spec requirement                                                                                                                                              | Gap                                                            | Resolution                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Step 3: accepting a finding applies the replacement server-side (verify text current, snapshot version, apply, approved→revision, counts, progress, activity) | Findings could only be _marked_ — nothing applied a suggestion | `applyFindingSuggestion` service + `applyFindingAction` + apply/edit-and-apply UI on the findings page |
| Step 4: find/replace may include or exclude front and back matter                                                                                             | Chapters only                                                  | Matter items included in preview and confirmed apply                                                   |
| Step 7: acronym rules in the style sheet                                                                                                                      | Column existed; schema and form did not expose it              | Added to validation schema, action, and form                                                           |
| Step 8: header text / footer text                                                                                                                             | Columns existed; profile schema and form did not expose them   | Added, shown when running headers are enabled                                                          |
| Step 19: Canva assembly instructions                                                                                                                          | Brief and specs existed without assembly steps                 | Assembly card added to the cover-brief page                                                            |
| Step 1: this document                                                                                                                                         | Missing                                                        | This document                                                                                          |

## Deliberate deviations (kept, with reasons)

- **Matter pages save explicitly, not by autosave.** They are short,
  edited rarely, and legally tinged; opening the copyright page to read
  it must not rewrite it. Conflict risk is negligible at this cadence.
- **Preview has no snapshot to invalidate.** It renders live from the
  same assembly the exporters use, so it can never be stale — a stronger
  property than stale-marking. Staleness tracking exists where it
  matters: on exports, via the input checksum.
- **Preview modes are profile-driven, not a four-way toggle.** Reflowable
  profiles render as flow, paged profiles as proportional sheets; mobile
  and desktop are handled responsively. A mode switch that contradicted
  the chosen profile would preview a book the author is not making.
- **Export uses the project's format profile.** One profile exists per
  project by design; a picker over a one-item list is noise. Revisit if
  reusable profiles ship.
- **Resource #2 is named "Book Cover Brief & Specs".** No Canva template
  files exist to bundle; shipping the original name without them would be
  a claim the product cannot back.
- **The cover brief is deterministic, not AI.** The spec permits either;
  invented material does the most damage precisely here.
- **Documentation is consolidated by subsystem** rather than one file per
  spec bullet. Mapping: style sheet → `find-replace.md` §house style and
  `deterministic-checks.md`; front/back matter → `front-back-matter.md`;
  TOC → `manuscript-assembly.md`; preview → `formatting-profiles.md`;
  DOCX/PDF → `exports.md`; export security → `security.md` +
  `export-storage.md`; context management/batching →
  `manuscript-review.md`.

## Environment limitations

- Signed-in Playwright journeys are gated on `E2E_CLERK_USER_EMAIL`
  (documented in `docs/testing.md`); 29 flows skip without it.
- The sandbox provides Chromium at
  `/opt/pw-browsers/chromium-1194/chrome-linux/chrome`, supplied via
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE` (the config already supports this).
- Vercel Blob is exercised through the storage abstraction with the test
  adapter; no production token exists in any environment here, by design.

## Implementation order used

1. Baseline verification (above).
2. Accept-and-apply findings — the largest functional gap.
3. Find/replace matter scope.
4. Style sheet acronym rules; formatting header/footer text.
5. Cover-brief assembly instructions.
6. Tests for the new behaviour, break-tested.
7. Documentation updates and this audit.
