# Phase 2 — Guided Book Planning and Project Creation

Phase 2 turns the Ebook Planning Workbook from a static resource into an
interactive application experience: a six-step wizard that saves as you type,
survives leaving and returning, and feeds real progress back to the dashboard.

## User flow

1. Sign in and open the dashboard.
2. Choose **Start a New Book**.
3. Enter a working title, book type, and an optional private description.
4. On create: the project, its book plan, and a "project created" activity are
   written in one transaction; stage is set to `book-vision`; the user lands in
   the wizard.
5. Work through the six steps. Answers autosave; required fields are checked
   only when continuing, so partial answers are never treated as errors.
6. Leave at any point (**Save & exit**, or just close the tab — a warning
   fires if a save is still pending). Returning reopens the saved state.
7. Reach the **Book Plan Summary**, edit any section from there, and mark the
   plan complete.
8. The dashboard and project list reflect the new stage and progress.

## Routes

| Route                                      | Purpose                                         |
| ------------------------------------------ | ----------------------------------------------- |
| `/dashboard/projects`                      | Owned projects, with sort and archived toggle   |
| `/dashboard/projects/new`                  | Create a project                                |
| `/dashboard/projects/[projectId]`          | Project overview and step checklist             |
| `/dashboard/projects/[projectId]/plan`     | The wizard (`?step=` selects a step)            |
| `/dashboard/projects/[projectId]/summary`  | Full plan summary and completion                |
| `/dashboard/projects/[projectId]/settings` | Rename, description, book type, archive, delete |

All are protected by middleware **and** re-check ownership server-side.

## The six steps

| Step             | Required fields                                                    | Optional fields                                       |
| ---------------- | ------------------------------------------------------------------ | ----------------------------------------------------- |
| Book Vision      | Working title, why writing, reader transformation, primary problem | Desired reader action, personal connection            |
| Reader Avatar    | Biggest challenge, desired outcome, experience level               | Age range, occupation, objections, fears, motivations |
| Book Positioning | Unique angle, book difference, core promise                        | Competing books, credibility reason                   |
| Writing Plan     | Target word count, daily word goal, weekly writing days            | Start date, completion date, preferred writing time   |
| Chapter Planner  | At least 3 chapters with a title or main topic                     | Key points, reader outcome, per-chapter word estimate |
| Review & Summary | —                                                                  | —                                                     |

The Book Vision working title doubles as the project title: changing it
renames the project.

## Database changes

Four schema changes, all in migration `0001` (see `docs/database.md` for the
full column reference):

1. **`projects` extended** — `internal_description`, `book_type`,
   `last_opened_at`, `archived_at`, plus a `(user_id, updated_at)` index.
2. **`project_status` and `project_stage` enums replaced** with the Phase 2
   vocabulary. The migration remaps any legacy Phase 1 values before casting,
   so it applies safely to a database that already holds rows.
3. **New tables** — `book_plans` (one per project), `chapter_plan_items`,
   `project_activities`.
4. **Constraints** — unique `book_plans.project_id`, unique
   `(project_id, sort_order)` on chapters, cascade deletes from users and
   projects down to plans, chapters, and activities.

Every `book_plans` column is nullable: the wizard saves partial work, and
"required" is enforced by Zod and the progress model rather than by NOT NULL.

## Validation rules

Schemas live in `lib/validations/` and come in two strengths:

- **Draft schemas** back autosave — all fields optional, but types and lengths
  still enforced so a malformed value never reaches the database.
- **Complete schemas** define "this section is finished" and run when the user
  continues.

Cross-field rules apply to both drafts and completed plans, because they are
incoherent at any stage:

- Word counts must be positive whole numbers.
- The daily word goal cannot exceed the book's total target.
- Weekly writing days must be 1–7.
- The completion date cannot precede the start date.
- At most 30 chapters; per-chapter word counts cannot be negative.

## Autosave strategy

`useAutosave` (`hooks/use-autosave.ts`):

- Saves after **1.2 s of idle typing**, and only when values actually changed
  (compared by serialized snapshot), so idle editing never hits the database.
- Reports **Saving / Saved / Unsaved changes / Save failed** as text plus icon
  in a polite live region — never colour alone.
- **Defers rather than races**: a change during an in-flight save queues one
  follow-up instead of issuing a parallel write, keeping writes ordered and
  bounding request volume.
- Registers a `beforeunload` warning while unsaved changes exist.
- Exposes `saveNow()` for Save & continue, Save & exit, and Back — navigation
  waits for the write and stays put if it fails.
- On failure the last-saved snapshot is left untouched, so the next keystroke
  retries automatically. Nothing invalid is ever persisted.

Chapters save as a whole-list replacement inside a transaction, which keeps
chapter numbers and sort order consistent with what the user sees after a
reorder.

## Progress calculation

Fully documented in `docs/progress-model.md`. In short: planning progress is a
weighted 0–100 score derived from saved answers, and planning contributes 25%
of overall project progress — so a finished plan shows 100% planning and 25%
overall, never 100% overall.

## Ownership enforcement

Fully documented in `docs/security.md`. In short: `getCurrentUserId()` takes no
arguments and derives identity from the Clerk session; every query carries a
`user_id` predicate; a non-owner gets the same not-found response as a
non-existent project.

## Accessibility

- Every field is wired to its label, helper text, and error via
  `aria-describedby`, with `aria-invalid` / `aria-required` set.
- Required and optional fields are marked **in words**, not styling alone.
- An error summary at the top of each step takes focus, states the count, and
  links to each field.
- Chapter reordering uses **move up / move down buttons** — a full keyboard
  path with no drag-and-drop requirement — and announces the new position in a
  live region while keeping focus on the pressed button.
- Step completion is announced as text ("Completed") for screen readers.
- Dialogs use Radix Alert Dialog, which traps focus and restores it on close.
- Card titles render as real headings via `asChild`, preserving the outline.

## Responsive design

- The step navigator collapses to a compact "Step N of 6" line below `lg`.
- Form controls are full width; no horizontal scrolling.
- The action bar is sticky at the bottom with a translucent backdrop, and
  wraps rather than overflowing on narrow screens.
- Chapter cards stack vertically and stay comfortably editable on mobile.

## Testing coverage

99 automated tests. See `docs/testing.md` for how to run them, including the
optional real-database integration suite.

## Known limitations

- The authenticated end-to-end journey is written but skipped: it needs Clerk
  test credentials and a test database. The **authorization boundary** specs
  run unconditionally.
- Integration tests need `TEST_DATABASE_URL`; they skip cleanly without it.
- Chapter reordering is buttons-only. Pointer drag-and-drop could be added
  later, but the keyboard path must remain.
- Sorting is server-side; there is no search yet (deliberately deferred).
- Deleting is a hard delete of the project row (children cascade); archiving is
  the recoverable option.
- `book_plans` rows are created eagerly with the project, so every project
  carries one row even if planning never starts.

## Phase 3 readiness

- `user_access.ai_monthly_limit` / `ai_usage_current_period` already exist for
  per-user AI quotas.
- `projects.current_stage` covers planning only; outline/writing stages will
  extend the enum.
- The plan captures everything an AI prompt needs — vision, avatar,
  positioning, and chapter structure — in structured columns.
- `project_activities` can absorb generation events without schema change.
- Progress weights are centralized in `lib/planning/steps.ts`, so adding the
  outline phase means adjusting one table plus `PLANNING_SHARE_OF_PROJECT`.
