# AI Manuscript Review

`lib/manuscript/review-service.ts` runs an AI read over the manuscript.
It is reached through `POST /api/projects/[id]/ai/review`, a route
handler rather than a server action, so it shares the generation
gateway's usage accounting, duplicate-request lock, and error mapping
with every other AI feature (`docs/ai-architecture.md`).

## Ten lenses, one at a time

`developmental`, `consistency`, `repetition`, `tone`, `point-of-view`,
`reading-level`, `clarity`, `flow`, `copyedit`, `custom`. Each has its
own versioned prompt (`REVIEW_PROMPT_VERSIONS` in
`lib/ai/prompts/review.ts`) and its own brief.

They are separate because they ask for genuinely different reading. A
single "review my book" pass produces a shallow mixture; asking one
question at a time produces findings an author can act on.

## The property that matters: coverage is never overstated

A 40,000-word book does not fit in one provider request.
`lib/manuscript/review-batching.ts` splits chapters into batches by
_estimated tokens_, not by count — ten short chapters and two long ones
are very different requests.

Then:

- Chapters stay in reading order and are **never split across batches**.
  A review that saw the second half of a chapter without its first half
  would produce confidently wrong findings about its opening.
- A single chapter over the budget is placed alone and marked
  `truncated`, rather than dropped. Dropping it would silently shrink
  coverage, which is the outcome this module exists to prevent.
- `chapterScope` on the run row is recorded **from the sections actually
  sent**, never from the model's `chapters_reviewed`. A model that
  hallucinated reading chapter 9 cannot write that into the audit row.
- If a batch fails, the findings from the others are kept, the run is
  marked `partial`, and `chapterScope` is narrowed to what was genuinely
  read.

Every result states its coverage: "Read 8 of 12 chapters in 2 passes."

## Digests, for cross-chapter passes

Consistency and repetition are inherently about the whole book. When the
book does not fit in one request, every chapter is digested once
(`chapter-digest`, a compact factual recap), and the review reads digests
of the chapters it was not given in full.

The prompt says which chapters are full text and which are summaries, and
instructs the model not to raise findings about chapters it only saw in
summary. A digest that fails is skipped rather than fatal — a consistency
pass with eleven of twelve digests is still useful.

## What a review may return

`lib/ai/schemas/review.ts`. The single most important property: **a
review returns findings, never a rewritten manuscript.** There is no
field anywhere in the schema that could carry a replacement chapter, and
`suggested_text` is bounded to `MAX_FINDING_TEXT` (1200 characters). A
model that wanted to rewrite the book has nowhere to put it.

`findings` is capped at 25. An unbounded array is a denial-of-wallet
vector as much as a usability problem.

`reviewSeveritySchema` is `info | low | medium | high`. **`blocking` is
deliberately absent.** Only deterministic checks can stop an export.

## Findings are filtered before they are stored

`filterUsableFindings` runs after schema validation, because these are
semantic problems a schema cannot express:

- A finding whose `original_text` is not actually in the manuscript
  cannot be located or shown in context, so it is dropped.
- A `suggested_text` identical to the original is not a suggestion.
- Two findings about the same passage are noise.

The count of what was dropped is returned and shown, so a review that
produced mostly unlocatable output is visible rather than silently
shrinking.

## What a review must never do

From `REVIEW_RULES` in the system prompt, and enforced by the schema
where it can be:

- Never invent citations, statistics, publication data, testimonials,
  sales figures, or credentials. A claim that would be stronger with a
  source gets "a source is needed" — never a supplied source, and never
  an assertion that the claim is false.
- Never adjudicate a fact. The tool cannot verify; it can only notice
  what is unsupported. `requires_author_judgment` is set for anything
  touching the author's intent, their facts, or their life.
- Never claim to be professional editorial review, and never claim to
  detect plagiarism.
- Never suggest imitating a specific living writer.

The last of these matters most in practice: an "editor" that cannot tell
"this claim needs a source" from "this claim is false" will confidently
tell a first-time author their own lived experience is wrong.

## Usage

`manuscript-review` and `chapter-digest` are their own usage weight
(`review`), not `chapter`. A review reads chapters; it does not write
one, and the usage page telling an author their allowance went on "full
chapters" would be quietly wrong.

A batched review therefore costs one request per batch, plus one per
digest when digests are needed. The UI warns that a long book takes a
minute for exactly that reason.
