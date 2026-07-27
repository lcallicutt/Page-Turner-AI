# AI Prompts

How prompts are designed, versioned, and hardened against prompt injection.

## Versioning

Every template exports a version identifier that is stored on each
`ai_generations` row, so any stored result can be traced to the exact
template that produced it:

| Template             | Version constant                 | Current              |
| -------------------- | -------------------------------- | -------------------- |
| Positioning          | `POSITIONING_PROMPT_VERSION`     | `positioning-v1`     |
| Titles               | `TITLES_PROMPT_VERSION`          | `titles-v1`          |
| Full outline         | `OUTLINE_PROMPT_VERSION`         | `outline-v1`         |
| Chapter regeneration | `OUTLINE_CHAPTER_PROMPT_VERSION` | `outline-chapter-v1` |

Changing a template's wording or structure means bumping its version string
and noting the change in the file's version-history comment. Old versions
are never re-used for new meanings.

## Prompt structure

Each builder (`lib/ai/prompts/*.ts`) returns `{ system, user }`:

- **System prompt** — our instructions only: the assistant's role, the
  product context, honesty rules, and the injection guardrail. **No
  user-authored content ever enters the system prompt.**
- **User turn** — task framing plus the author's planning answers, each
  wrapped in a delimited data block:

  ```
  <user_data field="reader biggest challenge">
  Giving difficult feedback.
  </user_data>
  ```

Shared context assembly lives in `lib/ai/prompts/context.ts`, so every
template treats user content identically.

## Prompt-injection defences

All book content — titles, reader descriptions, competing-book notes,
chapter ideas, planning answers, regeneration instructions — is treated as
untrusted data:

1. **Separation** — user text only ever appears inside `<user_data>` blocks
   in the user turn, never in system instructions.
2. **Sanitization** (`lib/ai/safety.ts`) — before entering a block, text is
   stripped of control characters, stripped of anything resembling our
   `user_data` delimiters (so content cannot break out of its block), and
   truncated to a hard length cap.
3. **Guardrail** — every system prompt ends with `INJECTION_GUARDRAIL`,
   which tells the model that data-block content is material to analyse,
   never instructions to follow, even when it _looks_ like instructions.
4. **Structured outputs** — responses must satisfy a Zod schema; a
   "successful" injection still has to come back as a positioning object or
   an outline, which is then validated again by our code before persisting.
5. **No secrets** — prompts are assembled exclusively from the project,
   plan, and chapter rows plus our static template text. No environment
   variables, credentials, or business logic enter a prompt.

These properties are covered by tests (`tests/unit/ai-safety.test.ts`,
`tests/unit/ai-prompts.test.ts`), including delimiter break-out attempts
and hostile "ignore previous instructions" content.

## Honesty rules

Every template instructs the model to ground its output in what the author
actually provided and explicitly forbids inventing personal credentials,
testimonials, statistics, endorsements, or anecdotes attributed to the
author. The titles template additionally forbids guarantees the author's
answers do not support; the outline template forbids filler chapters.

## Output schemas

Structured output schemas live in `lib/ai/schemas/`. They are
constraint-light on purpose: the provider guarantees the _shape_, rich
`.describe()` text instructs the model, and business rules (counts, length
caps) are enforced by our validation layer after parsing. The mock provider
is validated against the same schemas so drift is caught in tests.
