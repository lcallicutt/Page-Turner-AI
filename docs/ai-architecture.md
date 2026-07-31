# AI Architecture

Phase 3 adds AI generation (positioning, titles, outlines) behind a single
provider abstraction. This document explains the layers and the invariants
each one owns.

## Layers

```
UI (pages + client components)
  │  fetch POST /api/projects/[id]/ai/*        server actions (decisions/edits)
  ▼
Route handlers (app/api/projects/[projectId]/ai/*)
  │  auth → ownership → safe error mapping
  ▼
Feature flows (lib/ai/features.ts)
  │  load owned data → build versioned prompt → persist results
  ▼
Generation gateway (lib/ai/generation-service.ts)
  │  audit row (duplicate lock) → usage slot → provider → finalize
  ▼
Provider abstraction (lib/ai/provider.ts, lib/ai/types.ts)
  ├── AnthropicProvider (lib/ai/providers/anthropic.ts)
  └── MockProvider      (lib/ai/providers/mock.ts)
```

## Provider abstraction

Every AI feature is a **structured generation**: a versioned prompt goes in,
a Zod-validated object comes out. `AiProvider` has exactly one method,
`generateStructured`, so swapping vendors — or swapping in the test mock —
touches nothing above the provider layer.

- **Selection** — `AI_PROVIDER=anthropic|mock` (validated in `lib/env.ts`,
  resolved lazily by `getAiProvider()`).
- **Anthropic** — official TypeScript SDK, `client.messages.parse()` with
  `output_config.format` built by `zodOutputFormat`, so the response is
  parsed and schema-validated by the SDK. Model, max tokens, and timeout
  come from env (`ANTHROPIC_MODEL`, default `claude-opus-5`).
- **Mock** — deterministic offline outputs validated against the _same_
  schemas production uses. The default automated test suite makes **no real
  API calls**; schema drift breaks tests, not production.

## The generation gateway

`runStructuredGeneration` is the only path to a provider. In order:

0. **Reap** — any generation of this kind left `pending` by a crashed
   process, older than a full request timeout plus a margin, is marked
   failed and its usage slot returned (credited to the month it was taken
   in). Without this the duplicate lock below becomes permanent: the
   project would answer 409 forever with no in-app way to recover.
1. **Audit row** — inserts a `pending` row into `ai_generations`. A partial
   unique index (`project_id, kind` where `status = 'pending'`) makes the
   insert double as a duplicate-submission lock: a second click while a
   generation is in flight fails cleanly with a 409.
2. **Usage slot** — `reserveUsageSlot` (see docs/usage-limits.md) performs a
   guarded atomic increment; concurrent requests can never exceed the
   monthly limit.
3. **Provider call** — with the request's Zod schema.
4. **Persist** — the caller's `persist` step validates the output and writes
   the rows the author asked for. This runs _inside_ the gateway on
   purpose: a result that turns out to be unusable (an outline with no
   chapters, a write that fails) must not leave the audit row reading
   "succeeded" while the author is charged for output they never received.
5. **Finalize** — success records model and token counts; a failure records
   our internal error code (never a raw provider message).

The usage slot is refunded only when **nothing was delivered**. Once
`persist` has resolved the author owns the generated content, so a later
failure (the finalize write, say) records the failure without refunding —
refunding there would hand out a free generation and leave usage history
disagreeing with what is actually stored.

## Error taxonomy

Provider exceptions are mapped (most-specific first) onto `AiError` codes:
`configuration`, `rate-limited`, `timeout`, `overloaded`, `refusal`,
`invalid-output`, `provider`, `usage-limit`, `duplicate-request`. Clients
only ever see the fixed user-facing message for the code
(`AI_USER_MESSAGES`); raw provider errors never leave the AI layer, and
logs record error names/codes only.

## Route handlers vs server actions

- **Generation** (expensive, provider-calling) goes through POST route
  handlers under `/api/projects/[projectId]/ai/*`. The middleware protects
  the `/api/projects` namespace, and each handler re-derives the user from
  the session and re-checks project ownership before any work.
- **Decisions and edits** (accept positioning, select title, save/restore/
  approve outline) are server actions in `lib/actions/ai.ts` — they follow
  the same ActionResult, Zod-validation, and ownership patterns as Phase 2.

## Outline versioning

Outlines are stored as versions (`outlines` + `outline_chapters`):

- **Generate** and **restore** always append a new version and move the
  `is_current` flag. Old versions are never mutated or deleted.
- **Manual edits** collapse into a single _working copy_: the first edit
  after a generated/restored version snapshots a new `edited` version;
  subsequent autosaves update that working copy in place. Version history
  therefore stays meaningful (generations + restore points + edit spans)
  instead of one version per keystroke burst.
- **Chapter regeneration** builds a new version by copying every other
  chapter verbatim — approved or hand-edited work is never touched by a
  regeneration of a different chapter. The copy is taken from a **fresh
  read at persist time**, not from the snapshot read before the model call:
  generation takes seconds, and an autosave landing in that window would
  otherwise be silently reverted. Comparing outline ids would not be
  enough, because an autosave into an existing working copy rewrites its
  content in place and keeps the same id.
- **Approval** stamps `outline_status = approved` on the project; editing
  or restoring afterwards moves it back to `draft` because approval always
  refers to a specific outline state.

### Concurrency

Saving is optimistic-concurrency controlled. The editor sends the id of the
version it is writing to, and the whole read-decide-write runs in one
transaction that locks the project row first.

That id is **not fixed for the life of the editor**. The first edit to a
generated or restored outline snapshots a new working-copy version, so the
save returns the id that is current afterwards and the editor sends that one
next time. Without it, every save after the first would be rejected as its
own stale write — which is exactly what "stale" must never mean.

Every writer takes the same project-row lock: saving, restoring, approving,
and `createOutlineVersion` (so generation serializes against saves too).
With that in place the guard closes these races:

- A late autosave from an editor that has since been replaced — the author
  hit "generate new outline", or restored a version — carries an id that is
  no longer current and is discarded rather than overwriting the new
  content. The client is told the save was superseded, reports it as a
  failed save (so the hook does not mark unsaved work as saved), stops
  autosaving, and reloads.
- An approval landing in another tab can no longer slip between reading
  `outline_status` and writing, which would have rewritten the approved
  snapshot in place.

As defence in depth, the in-place rewrite itself only matches a row that is
still `is_current` and still `source = 'edited'`, so a generated or restored
version that history points at can never be mutated.

## What is stored where

| Data                                                                | Table                                     | Notes                                                                 |
| ------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------- |
| Request metadata (kind, status, prompt version, tokens, error code) | `ai_generations`                          | Never stores prompts or outputs                                       |
| Positioning results                                                 | `positioning_recommendations`             | Full structured output as jsonb; `accepted_at` marks the accepted one |
| Title options                                                       | `title_options`                           | One row per option; `selected_at` marks the choice                    |
| Outline versions                                                    | `outlines`, `outline_chapters`            | Append-only versioning                                                |
| Monthly usage                                                       | `ai_usage_periods`                        | See docs/usage-limits.md                                              |
| Chapter prose                                                       | `manuscript_chapters`, `chapter_sections` | Sanitized rich text; word counts recomputed server-side               |
| Chapter snapshots                                                   | `chapter_versions`                        | Append-only; version N is the text _at_ version N                     |
| The author's research                                               | `project_sources`                         | Private; never logged, never crosses a project                        |

## Phase 4: the target-keyed duplicate lock

`ai_generations` carries a nullable `target_id` — a chapter or section id
for chapter-writing kinds, null for project-wide ones. The partial unique
index is `(project_id, kind, coalesce(target_id, project_id))`.

The `coalesce` is not cosmetic. A plain three-column index would not
constrain project-wide kinds at all, because NULL never conflicts with
NULL in a unique index, so Phase 3's duplicate guard would have silently
stopped working. Folding a null target down to the project id keeps those
kinds locked exactly as before while letting two different chapters draft
at once instead of queueing a whole book behind one request. The
stale-generation reaper is scoped to the same target, or a request for
one chapter would clear a genuinely in-flight generation for another.

`target_id` is deliberately not a foreign key: generations outlive the
rows they produced, and an audit trail that vanishes when a chapter is
deleted is not an audit trail.

## Phase 4: what a generation may write

Only a chapter _draft_ replaces content. It threads the editor's
`expectedVersion` through the model call and re-checks it inside the
write, so a draft finishing after the author edited is discarded — and
because the persist step throws, the gateway refunds the usage slot. The
author kept nothing, so they are charged nothing.

Everything else — chapter parts, selection edits — returns a proposal and
writes nothing. Acceptance is an ordinary chapter save with the usual
version check. There is no path by which AI output reaches the database
without the author having seen it.

Model output is prose, never markup. It is converted to the stored subset
and sanitized on the way in, exactly like text typed into a browser: **a
model is not a trusted source.**

Prompt-injection defences are documented in docs/ai-prompts.md; security
properties in docs/security.md.

## Phase 5: manuscript review

Review goes through the same gateway as every other feature, via
`POST /api/projects/[id]/ai/review`. Two kinds are added:
`manuscript-review` and `chapter-digest`, both weighted `review` rather
than `chapter` — a review reads chapters, it does not write one.

Three things are specific to it:

- **A run may span several gateway calls.** A long book is batched, and
  each batch is its own generation. Batches run sequentially, so the
  duplicate-request index (keyed on project + kind + target) never
  rejects a run against itself.
- **A failed batch does not discard the rest.** The findings already
  collected are kept, the run is marked `partial`, and its recorded scope
  is narrowed to what was genuinely read. Throwing away good findings
  because a later request timed out would be worse for the author than
  either alternative.
- **The persist step is where a review is judged usable.** Findings whose
  quotation is not in the manuscript are filtered there, before the audit
  row is finalized, so a run that produced nothing locatable is recorded
  honestly rather than counted as a clean bill of health.

Nothing a review returns reaches a chapter. The output is rows in
`manuscript_findings`, which the author acts on in the editor through the
ordinary save path. See `docs/manuscript-review.md`.
