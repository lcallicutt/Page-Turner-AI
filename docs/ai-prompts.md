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

### Phase 4: writing in a real person's voice

Chapter prompts carry `AUTHENTICITY_RULES` (`lib/ai/prompts/chapter.ts`)
in the system prompt, where no user content can reach them. The rules
matter more here than anywhere else in the product, because the output is
prose a named human being will publish under their own name:

- **Never invent a personal experience and present it as the author's.**
  No childhood stories, career events, client outcomes, revenue figures,
  customer testimonials, credentials, awards, hardships, family details,
  or medical experiences.
- **Never invent statistics, studies, or citations**, and never attribute
  a claim to a named source unless the author supplied that attribution.
- Where a chapter genuinely needs the author's own material, write a
  marked `[AUTHOR: ...]` placeholder and report it in `gapsToFill`.
- Do not reproduce long copyrighted passages.
- Do not imitate the distinctive style of a specific named living writer,
  **even if asked to**.

An honest gap beats a convincing invention. A first-time author cannot
fact-check a fabricated anecdote about their own life that they did not
know was there — and the review page surfaces remaining placeholders
before a chapter can be approved with a gap still in it.

`writing_profiles` offers no field that could name an author to imitate.
The feature is kept out of scope by giving it nowhere to live, which a
unit test asserts.

### Phase 4: the writing voice is our words, not the author's

The profile's enumerated choices (person, formality, reading level, three
intensity dials, three toggles) are translated into instructions _we_
wrote. The author's two free-text fields still travel through the user
turn as delimited data, so nothing they type becomes an instruction.

### Phase 4: what a chapter prompt is given

The chapter's brief, its outline entry, the sources the author attached to
**that chapter**, and its neighbours as titles and summaries only — never
neighbouring chapter bodies. Source reads are scoped by project and owner
on both sides of the join, so material from another book can never enter
a prompt.

Selection editing verifies the submitted passage actually appears in the
stored chapter before building a prompt. Without that, a client could pass
any text as "the selection" and have it processed under the book's
context.

### Phase 5: what a review prompt is given

The chapters in this batch as delimited data, bounded per chapter; the
author's style sheet as delimited data; digests of chapters _not_ in the
batch; and an explicit scope note stating how many of the book's chapters
this request contains. The model is told not to raise findings about
chapters it saw only in summary, and to list in `chapters_reviewed` only
what it actually read — though nothing downstream trusts that field
(`docs/manuscript-review.md`).

`REVIEW_RULES` carries the constraints that matter most:

- Quote verbatim, so a finding can be located.
- `suggested_text` replaces the quoted passage and nothing more.
- Set `requires_author_judgment` whenever the answer depends on the
  author's intent, their facts, or their life.
- Never invent citations, statistics, publication data, testimonials,
  sales figures, or credentials. A claim that needs a source gets "a
  source is needed" — not a supplied source, and not an assertion that
  the claim is false.
- Write as a thoughtful reader, not as a certified editor. This is not
  professional editorial review and never claims to be.

The last two exist because an "editor" that cannot distinguish "this
claim needs a source" from "this claim is false" will confidently tell a
first-time author their own lived experience is wrong.

## Output schemas

Structured output schemas live in `lib/ai/schemas/`. They are
constraint-light on purpose: the provider guarantees the _shape_, rich
`.describe()` text instructs the model, and business rules (counts, length
caps) are enforced by our validation layer after parsing. The mock provider
is validated against the same schemas so drift is caught in tests.

## Launch prompts (Phase 7)

`lib/ai/prompts/launch.ts` defines `LAUNCH_PROMPT_VERSIONS` (twelve
kinds, all `-v1`): strategy, email campaign/message/revision, subject
lines, social campaign/post, platform adaptation, cover reveal,
outreach, review request, retrospective. Same delimiter discipline as
every other prompt; the launch honesty rules are the product's
strictest (no invented sales, reviews, rankings, reach, scarcity,
deadlines, discounts, credentials, or partnerships — missing facts
become labeled `[AUTHOR: …]` placeholders). Outreach prompts never
receive a contact's name, email, or handle — at most a contact type and
the relationship in the author's words. Schemas in
`lib/ai/schemas/launch.ts` leave no slot for fabricated performance
data; deterministic checks (`lib/launch/content-checks.ts`) run on top
of model output for subject lines and review requests.
