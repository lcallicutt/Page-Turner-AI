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

1. **Audit row** — inserts a `pending` row into `ai_generations`. A partial
   unique index (`project_id, kind` where `status = 'pending'`) makes the
   insert double as a duplicate-submission lock: a second click while a
   generation is in flight fails cleanly with a 409.
2. **Usage slot** — `reserveUsageSlot` (see docs/usage-limits.md) performs a
   guarded atomic increment; concurrent requests can never exceed the
   monthly limit.
3. **Provider call** — with the request's Zod schema.
4. **Finalize** — success records model and token counts; failure records
   our internal error code (never a raw provider message) and releases the
   usage slot so failed generations don't consume the allowance.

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
  regeneration of a different chapter.
- **Approval** stamps `outline_status = approved` on the project; editing
  or restoring afterwards moves it back to `draft` because approval always
  refers to a specific outline state.

## What is stored where

| Data                                                                | Table                          | Notes                                                                 |
| ------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------- |
| Request metadata (kind, status, prompt version, tokens, error code) | `ai_generations`               | Never stores prompts or outputs                                       |
| Positioning results                                                 | `positioning_recommendations`  | Full structured output as jsonb; `accepted_at` marks the accepted one |
| Title options                                                       | `title_options`                | One row per option; `selected_at` marks the choice                    |
| Outline versions                                                    | `outlines`, `outline_chapters` | Append-only versioning                                                |
| Monthly usage                                                       | `ai_usage_periods`             | See docs/usage-limits.md                                              |

Prompt-injection defences are documented in docs/ai-prompts.md; security
properties in docs/security.md.
