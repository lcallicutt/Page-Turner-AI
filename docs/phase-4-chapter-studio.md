# Phase 4 — AI Chapter Writing Studio

Turns an approved outline into a written manuscript: chapter drafting,
section-by-section writing, AI editing on a selection, version history,
and chapter review and approval.

## What exists after this phase

| Route                                        | Purpose                                         |
| -------------------------------------------- | ----------------------------------------------- |
| `/dashboard/projects/[id]/manuscript`        | The studio: chapter list, word totals, progress |
| `…/manuscript/writing-profile`               | The voice every generation writes in            |
| `…/manuscript/sources`                       | The author's private research library           |
| `…/manuscript/chapters/[chapterId]`          | The editor, generation, and AI editing          |
| `…/manuscript/chapters/[chapterId]/brief`    | What this chapter is for, plus its sources      |
| `…/manuscript/chapters/[chapterId]/versions` | History, restore, and comparison                |
| `…/manuscript/chapters/[chapterId]/review`   | Pre-approval checks and approval                |

| Endpoint                           | Kind                                                      |
| ---------------------------------- | --------------------------------------------------------- |
| `POST /api/chapters/[id]/draft`    | `chapter-draft-generation`                                |
| `POST /api/chapters/[id]/part`     | `chapter-{introduction,conclusion,transition}-generation` |
| `POST /api/chapters/[id]/edit`     | one of the eight editing kinds                            |
| `POST /api/chapters/[id]/summary`  | `chapter-summary-generation`                              |
| `POST /api/sections/[id]/generate` | `chapter-section-generation`                              |

Eight new tables: `manuscripts`, `manuscript_chapters`, `chapter_briefs`,
`chapter_sections`, `chapter_versions`, `writing_profiles`,
`project_sources`, `chapter_source_links`. Migration `0005`.

## The decisions worth knowing

### Chapter content is a seven-tag HTML subset

`lib/manuscript/rich-text.ts` accepts `p`, `h2`, `h3`, `blockquote`, `ul`,
`ol`, `li`, `strong`, `em`, `br` — and no attributes at all. The
sanitizer is an **allow-list**: it rebuilds the document from the tags it
recognizes and discards everything else, so a tag nobody anticipated is
dropped by default rather than surviving because no rule matched it.
`script`, `style`, `iframe`, `object`, `embed`, and `template` lose their
contents too.

The server is the only writer, and it sanitizes on every path — including
the ones persisting AI output. **A model is not a trusted source.** Its
prose is converted from plain text and sanitized exactly like text typed
into a browser.

The editor is a `contenteditable` region rather than an editor framework.
A framework would add a large dependency whose output the server would
still have to sanitize, and the grammar is small enough not to need one.

### Word counts are computed server-side, always

`countWords` in `lib/manuscript/rich-text.ts` is the single definition. It
flattens markup to plain text (turning block boundaries into newlines, so
`<p>one</p><p>two</p>` counts two words rather than reading as `onetwo`)
and counts runs containing a letter or number.

The client never sends a count. `saveChapterSchema` has no such field, and
every write path recomputes from the stored body. This matters because
the dashboard, the progress bar, and the manuscript status are all derived
from these numbers.

### Version N is the text at version N

`chapter_versions` rows are append-only snapshots of what a chapter
_became_, not what it replaced. An author who opens history and restores
"v3" gets the text they saw labelled v3.

Restoring appends rather than rewinds: the current text is snapshotted
first, so restoring by mistake is itself undoable. Nothing in the codebase
updates or deletes a version row.

### Optimistic concurrency on every chapter write

`manuscript_chapters.current_version` is the token. The editor sends the
version it loaded; if the chapter has advanced since — another tab, a
generation, an applied edit — the write is refused. The read-decide-write
runs in a transaction holding a row lock, so two concurrent saves
serialize rather than both believing they are current.

A refusal is reported as `stale`, never as success. Returning `ok` for a
write that did not land would leave the author looking at a "Saved" badge
over text that was silently dropped — the exact failure Phase 3 shipped
and had to fix.

### AI output is always a proposal

Selection edits and generated chapter parts come back to the browser and
sit beside the author's own text until they press Apply, which routes
through the ordinary save with its version check. **There is no endpoint
that applies an AI edit directly.**

Chapter _drafts_ are the exception: they replace the body, which is why
`expectedVersion` is threaded through the generation and re-checked after
the model call. A draft that finishes after the author edited is
discarded — and the usage slot is refunded, because they kept nothing.

### The selection must actually be in the chapter

Before an editing action runs, the submitted selection is located inside
the stored chapter text (whitespace-normalized on both sides). Without
this a client could pass any text as "the selection" and have it
processed under the book's context — both a way to launder arbitrary
prompts through a project and a way to spend an allowance on text that is
not in the book. The check runs before the gateway, so a rejected
selection reserves no slot.

### The duplicate lock is keyed on the target

`ai_generations` gained a nullable `target_id`, and the partial unique
index became `(project_id, kind, coalesce(target_id, project_id))`.

The `coalesce` is load-bearing. A plain three-column index would not
constrain the Phase 3 kinds at all, because NULL never conflicts with
NULL in a unique index — the existing guard would have silently stopped
working. Folding a null target down to the project id keeps those locked
exactly as before, while letting two different chapters draft at once
instead of queueing a whole book behind one request.

The stale-generation reaper is scoped to the same target for the same
reason: by project and kind alone, a request for one chapter would clear
a genuinely in-flight generation for another.

### Sources never cross a project boundary

`project_sources` holds the author's unpublished material. Two rules are
enforced everywhere it is read:

1. **Private.** Content is never written to logs or the activity feed —
   only titles are.
2. **Never crosses a boundary.** Every read is scoped by project _and_
   user. `listChapterSources` carries the owner on both sides of its join
   and demands the source share the chapter's project, so even a link row
   written with a mismatched source returns nothing.

Only sources the author attached to _this_ chapter reach a prompt.

### Authenticity rules live in the system prompt

`AUTHENTICITY_RULES` in `lib/ai/prompts/chapter.ts` sits where no user
content can reach it. The rule that matters most:

> Never invent a personal experience and present it as the author's.

No childhood stories, career events, client outcomes, revenue figures,
testimonials, credentials, awards, hardships, family details, or medical
experiences. No invented statistics, studies, or citations. Where a
chapter genuinely needs the author's own material, the model writes a
marked `[AUTHOR: ...]` placeholder and reports it in `gapsToFill`.

**An honest gap is better than a convincing invention.** A first-time
author cannot fact-check a fabricated anecdote about their own life that
they did not know was there, and it would be published under their name.

The review page surfaces any remaining placeholders before approval, so a
chapter is not approved with a gap still in it.

Imitating a specific named living writer is refused even on request, and
`writing_profiles` deliberately offers no field to ask for it — the
feature is kept out of scope by giving it nowhere to live.

### Approval locks a chapter

An approved chapter rejects writes, generations, and restores until it is
explicitly reopened. Approving an empty chapter is refused outright: it
would count toward progress and toward "manuscript complete" while
contributing nothing to the book.

### Outline drift is reported, never acted on

If the outline moves on after the workspace was seeded, the studio says
so and stops. Re-seeding automatically would delete chapters the author
has written.

## Progress

Chapter writing is worth **30 points** of the project's 100. Within it,
drafting earns 70% of a chapter's share and approval the remaining 30% —
without that split, an author who had drafted their whole book would
watch the bar sit at zero until they started approving.

A fully drafted and approved manuscript reads **75**, not 100. The
remaining 25 belongs to editing (10), publishing preparation (5), and
launch (10), which are declared as constants in
`lib/planning/progress.ts` rather than left implicit. See
`docs/progress-model.md`.

## Deliberately out of scope

Final DOCX and PDF export, KDP upload, Stripe billing, full copyediting,
plagiarism detection, citation verification, and launch marketing tools.
The architecture leaves room for them: chapter content is stored as a
clean, structured subset that an exporter can walk; `generation_weight`
gives billing somewhere to hang differential pricing; and chapter
versions give a copyediting pass somewhere to record its changes.

## Testing

- `tests/unit/manuscript-rich-text.test.ts` — 34 sanitizer and word-count tests
- `tests/unit/manuscript-stats.test.ts` — 19 statistics and progress tests
- `tests/unit/manuscript-validation.test.ts` — 23 tests on what a payload may not assert
- `tests/unit/chapter-prompts.test.ts` — 32 prompt-safety tests
- `tests/integration/manuscript.integration.test.ts` — 26 tests against real PostgreSQL
- `tests/integration/chapter-generation.integration.test.ts` — 18 generation-flow tests
- `tests/e2e/manuscript.spec.ts` — 14 authorization-boundary tests

Every suite above was checked against a deliberately reintroduced bug
before being trusted. See `docs/testing.md`.
