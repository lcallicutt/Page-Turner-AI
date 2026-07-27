# Phase 3 — AI Positioning, Title Generation, and Outline Builder

What Phase 3 shipped, how the workflow fits together, and the decisions
behind it. Companion documents: docs/ai-architecture.md (layers),
docs/ai-prompts.md (prompt design and injection defences),
docs/usage-limits.md (monthly allowance), docs/progress-model.md (updated
weights).

## The workflow

Planning (Phase 2) feeds three AI stages, each building on the last:

1. **AI Positioning** (`/dashboard/projects/[id]/ai-positioning`) — turns
   the author's Book Vision, Reader Avatar, and Positioning answers into a
   structured recommendation (statement, refined angle, market gap,
   audience insight, USPs, promise, risks). Regeneration appends
   candidates; the author _accepts_ one. Accepted work is never
   overwritten.
2. **Title Generator** (`/titles`) — ten title+subtitle options per run
   across six naming styles, informed by the accepted positioning. The
   author selects an option or writes a custom title; the choice is stamped
   onto the project (`selected_title` / `selected_subtitle`).
3. **Outline Builder** (`/outline`) — generates a full outline
   (introduction, chapters with key points / reader outcomes / optional
   sections, conclusion) that respects the author's planned chapters where
   they exist. The editor autosaves, supports add/remove/reorder, and can
   regenerate a single chapter with optional guidance while every other
   chapter is preserved verbatim.
4. **Review & approve** (`/outline/review`) — reads the outline as a
   reader would, shows full version history with one-click restore, and
   records approval. Editing after approval moves the outline back to
   draft.

Supporting pages: `/generations` (per-project audit trail) and
`/dashboard/account/usage` (monthly allowance).

## Key decisions

- **One provider interface.** Everything is a structured generation
  against a Zod schema. `AI_PROVIDER=mock` swaps in a deterministic
  offline provider used by all automated tests and credential-free dev.
- **Route handlers for generation, server actions for decisions.**
  Expensive provider calls live at POST `/api/projects/[id]/ai/*` with
  middleware protection plus per-handler auth/ownership; accepting,
  selecting, editing, restoring, and approving are ordinary server actions.
- **Append-only outline versions with a working copy.** Generations and
  restores always create versions; manual edits collapse into one
  editable "working copy" version so autosave doesn't flood history.
- **Metadata-only audit trail.** `ai_generations` records what ran, when,
  with which prompt version and token counts — never book content.
- **Fair usage accounting.** Slots are reserved atomically before the
  provider call and released on failure; duplicates are suppressed by a
  partial unique index rather than client-side state.

## Progress model (updated)

| Milestone                             | Overall points            |
| ------------------------------------- | ------------------------- |
| Planning workbook (weighted sections) | up to 20                  |
| Positioning accepted                  | +5                        |
| Title selected                        | +5                        |
| Outline drafted                       | +8 (replaced by approval) |
| Outline approved                      | +15                       |

A completed plan with an approved outline lands at **≈45%** — the writing,
editing, publishing, and launch phases own the rest. All progress is
derived server-side (`lib/db/progress.ts`); nothing is accepted from the
client.

## Stage tracking

`projects.ai_stage` advances monotonically
(`not-started → positioning → titles → outline → outline-approved`) and
never rewinds when an author revisits an earlier tool.
`projects.outline_status` (`none → draft → approved`) tracks the outline
lifecycle; `project.status` moves to `outline` once an outline exists.

## What Phase 3 deliberately does not do

- No real-time streaming of generations (results land on refresh; the
  gateway is compatible with adding streaming later).
- No AI writing of manuscript prose — that is Phase 4.
- No entitlement gating by purchase (Stripe phase); the usage limit is the
  cost ceiling.
- No editing of section breakdowns in the editor — chapter regeneration is
  the intended way to reshape sections; they are carried through saves
  untouched.
