# Progress Model

Two different percentages exist in PageTurner AI. Confusing them would tell a
user their ebook is finished when they have only finished planning it, so the
distinction is deliberate and enforced in code.

| Number                       | Range | Meaning                                       | Where it lives                                 |
| ---------------------------- | ----- | --------------------------------------------- | ---------------------------------------------- |
| **Planning progress**        | 0–100 | How much of the planning workbook is done     | Computed on read (`calculatePlanningProgress`) |
| **Overall project progress** | 0–100 | How far the whole publishing journey has come | Stored in `projects.progress_percentage`       |

**Phase 3 split the opening stretch of the journey into planning (20 points)
and the AI stages (up to 25 points):**

| Milestone                              | Overall points                                        |
| -------------------------------------- | ----------------------------------------------------- |
| Planning workbook, weighted by section | up to **20** (`PLANNING_SHARE_OF_PROJECT` = 0.2)      |
| Positioning recommendation accepted    | **+5** (`POSITIONING_POINTS`)                         |
| Title selected                         | **+5** (`TITLE_POINTS`)                               |
| Outline drafted                        | **+8** (`OUTLINE_DRAFT_POINTS`, replaced by approval) |
| Outline approved                       | **+15** (`OUTLINE_APPROVED_POINTS`)                   |

A perfectly completed plan with an accepted positioning, a selected title,
and an approved outline therefore shows:

- Planning progress: **100%**
- Overall project progress: **≈45%**

The remaining 55% is reserved for writing, editing, publishing, and
launching in later phases. `calculateProjectProgress` sums planning points
and `calculateAiPoints`, and unit tests assert both the 45% landmark and
that early milestones never present the ebook as complete. Draft-outline
credit (8) is _replaced_ by approval credit (15), not stacked.

## Section weights

Planning progress is a weighted sum of six sections (`lib/planning/steps.ts`):

| Section          | Weight |
| ---------------- | ------ |
| Book Vision      | 20%    |
| Reader Avatar    | 20%    |
| Book Positioning | 20%    |
| Writing Plan     | 15%    |
| Chapter Planner  | 20%    |
| Review & Summary | 5%     |

The weights sum to 100, which is asserted by a test so the model cannot drift.

## How each section is scored

Progress is **derived from saved answers**, never from which route the user is
on. Visiting a step does not advance progress; answering it does.

- **Book Vision, Reader Avatar, Positioning, Writing Plan** — the fraction of
  that section's fields that hold a non-blank value. Optional fields count
  toward the score, so a section with only its required answers filled in is
  genuinely partial rather than complete.
- **Chapter Planner** — 70% for reaching the three-chapter minimum
  (`min(chapters / 3, 1)`), 30% for per-chapter detail (key points and reader
  outcome). Chapters count only when they carry a working title or a main
  topic, so the five blank starter rows never inflate progress.
- **Review & Summary** — 1 once `planning_completed_at` is set, otherwise 0.

Whitespace-only strings and empty arrays count as blank.

## Required fields vs. progress

These are separate ideas:

- **Progress** measures how much has been answered, including optional fields.
- **Requirements** (`getStepRequirements`) measure whether a section's
  _required_ answers are present. This drives the step checkmarks and gates
  "Mark planning complete".

A plan can therefore be completable at, say, 64% progress — every required
answer is present, but optional ones are still blank. That is intentional:
users are never forced to fill in every field.

## Where progress is written

`syncProjectProgress` in `lib/db/progress.ts` is the single write path for
`projects.progress_percentage`. It reloads the plan, chapters, accepted
positioning, selected title, and outline status from the database after
every autosave, chapter save, completion, and AI milestone — the request
body is never trusted, so a client cannot inflate its own progress. The AI
state that feeds it (`AiProgressState`) is likewise derived from saved rows:
an accepted `positioning_recommendations` row, `projects.selected_title`,
`projects.outline_status`, and — from Phase 4 — the manuscript's own
chapter rows.

## The journey's weights

| Stage                  | Points | Built   |
| ---------------------- | ------ | ------- |
| Guided planning        | 20     | Phase 2 |
| Positioning + title    | 10     | Phase 3 |
| Outline                | 15     | Phase 3 |
| Chapter writing        | 30     | Phase 4 |
| Editing and formatting | 10     | Phase 5 |
| Publishing preparation | 5      | Phase 6 |
| Launch preparation     | 10     | later   |

The one unbuilt stage is declared as a constant in
`lib/planning/progress.ts` rather than left implicit. That is what keeps
the bar honest: a project with a fully drafted and approved manuscript
reads **75**; edited, formatted, and exported reads **85**; and fully
prepared, published, and verified reads **90** — never 100, because the
last 10 points belong to launch preparation.

## Chapter writing progress

Within its 30 points, drafting a chapter earns 70% of that chapter's
share and approving it the remaining 30%. Without the split, an author
who had drafted their entire book would watch the bar sit at zero until
they started approving — which misreports real progress badly enough to
be discouraging.

`calculateWritingCompletion` in `lib/manuscript/stats.ts` owns the
arithmetic, and its input is the stored word counts and chapter statuses.
The figure is clamped to 0-1 before it is scored, so a caller passing
something outside that range cannot inflate the whole project.

## Editing and formatting progress

Within its 10 points, `EDITING_WEIGHTS` splits the stage:

| Step                             | Share |
| -------------------------------- | ----- |
| A review has run                 | 10%   |
| Every finding has been looked at | 15%   |
| No blocking findings remain      | 25%   |
| Front matter is complete         | 15%   |
| Back matter is added             | 10%   |
| Formatting is configured         | 10%   |
| The preview has been seen        | 5%    |
| An export succeeded              | 10%   |

Reviewing and resolving is half the stage; generating a file is a tenth.
That ratio is deliberate — **exporting an unreviewed manuscript is not
the same as finishing one**, and a progress bar that paid out mostly for
pressing "export" would teach exactly the wrong habit.

`calculateEditingState` in `lib/manuscript/editing-progress.ts` derives
all eight flags from stored rows on every sync. The definitions are
strict:

- "Front matter complete" means a title page **and** a copyright page
  exist, are enabled, and have real content — not that rows were
  created. An enabled but empty page exports as a blank sheet, and
  crediting it would reward the wrong thing.
- "Every finding looked at" requires a review to have actually run. A
  manuscript with no findings does not earn it by default.
- "Previewed" is inferred from formatting having been configured.
  Previewing is a read, and tracking it separately would mean writing to
  the database on every page view.
- A **deleted** export file still counts. The author did successfully
  export; they simply cleaned up afterwards.

Like every other input, the figure is clamped to 0-1 before it is scored.

## Publishing preparation progress

Within its 5 points, `PUBLISHING_WEIGHTS` in `lib/publishing/readiness.ts`
splits the stage across thirteen steps (formats 5%, final export 15%,
metadata 15%, description 10%, keywords 10%, categories 10%, pricing
10%, ISBN 5%, files 10%, checklist 5%, proof 3%, listing 1%, Author
Central 1%). Three concepts stay separate — preparation progress,
ready-for-upload, and published-and-verified — and all are derived from
stored rows by `derivePublishingState`. See
`docs/phase-6-publishing-prep.md`.

## Launch preparation progress (the final 10 points)

Phase 7 consumes `LAUNCH_POINTS`. `deriveLaunchState`
(lib/launch/launch-service.ts) produces a completion fraction over the
**selected journey only**: thirteen weighted components summing to 100
(strategy 8, timeline 10, checklist init 5, book/listing 10, assets 12,
email 15, social 15, outreach 8, reviews 5, launch day 5, post-launch
4, results 1, retrospective 2 — `lib/launch/readiness.ts`). Components
for unselected channels leave both the numerator and the denominator,
so:

- an evergreen launch never requires countdown posts;
- a same-day launch never requires a 30-day timeline;
- an email-only launch is never blocked by missing social content, and
  vice versa;
- a minimal launch still completes the essential listing, launch-day,
  and follow-up tasks;
- a skipped required task never counts as complete.

**The project reaches 100 exactly when the author's selected launch
journey is complete** — derived server-side by `syncProjectProgress`
(which reuses the already-derived publishing state), clamped like every
other input, and never accepted from a client or from AI. Full model:
docs/launch-readiness.md.
