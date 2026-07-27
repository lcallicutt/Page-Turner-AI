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
and `projects.outline_status`.
