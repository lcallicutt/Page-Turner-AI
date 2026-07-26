# Progress Model

Two different percentages exist in PageTurner AI. Confusing them would tell a
user their ebook is finished when they have only finished planning it, so the
distinction is deliberate and enforced in code.

| Number                       | Range | Meaning                                       | Where it lives                                 |
| ---------------------------- | ----- | --------------------------------------------- | ---------------------------------------------- |
| **Planning progress**        | 0–100 | How much of the planning workbook is done     | Computed on read (`calculatePlanningProgress`) |
| **Overall project progress** | 0–100 | How far the whole publishing journey has come | Stored in `projects.progress_percentage`       |

**Planning contributes 25% of the overall journey.** A perfectly completed
book plan therefore shows:

- Planning progress: **100%**
- Overall project progress: **25%**

The remaining 75% is reserved for outlining, writing, editing, publishing, and
launching in later phases. `calculateProjectProgress` multiplies planning
progress by `PLANNING_SHARE_OF_PROJECT` (0.25), and a unit test asserts a
finished plan never yields 100 overall.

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

`syncProgress` in `lib/actions/planning.ts` recomputes both numbers from the
saved plan after every autosave, chapter save, and completion, then writes the
overall figure to `projects.progress_percentage`. Because it reloads from the
database rather than trusting the request body, a client cannot inflate its
own progress.
