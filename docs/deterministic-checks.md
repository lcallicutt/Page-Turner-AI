# Deterministic Checks

`lib/manuscript/deterministic-checks.ts` finds problems that can be found
by looking, with no model involved. They are instant, free, cost no AI
allowance, and — unlike a review — they are certain.

That certainty is why deterministic checks are the **only** source of
`blocking` findings. See `docs/findings.md`.

## What they look for

| Check                       | Severity             | Why it is certain                            |
| --------------------------- | -------------------- | -------------------------------------------- |
| Unresolved placeholder      | `blocking`           | `[BRACKETS]` from a template are still there |
| Malformed content           | `blocking`           | Assembly could not parse the chapter         |
| Duplicate heading           | `medium`             | Two headings share a title                   |
| Chapter far under target    | `medium`             | Stored word count vs the author's own target |
| Chapter far over target     | `low`                | Same                                         |
| Very long paragraph         | `low`                | Word count in one block                      |
| Repeated phrase             | `low`, author's call | The same six words, four or more times       |
| Inconsistent term           | `medium`             | Contradicts the author's own style sheet     |
| Inconsistent capitalization | `low`                | Same                                         |
| Missing conclusion          | `low`                | The chapter brief asked for one              |

Thresholds are constants at the top of the file: `LONG_PARAGRAPH_WORDS`
(250), `UNDER_TARGET_RATIO` (0.5), `OVER_TARGET_RATIO` (1.6),
`PHRASE_REPEAT_THRESHOLD` (4), `PHRASE_LENGTH` (6).

## The placeholder patterns are narrow on purpose

`PLACEHOLDER_PATTERNS` matches the specific placeholder shapes the
product's own templates emit. It deliberately does **not** match every
bracketed phrase.

Square brackets are ordinary punctuation in nonfiction — quoting with an
`[sic]`, or clarifying inside a quotation — and a check that flagged
every one of them as blocking would stop authors publishing books that
were fine. A check that blocks an export has to be right.

## Repeated phrases are the author's call

Every repeated-phrase finding is created with
`requiresAuthorJudgment: true`, and the list is capped at 15.

Deliberate repetition is a teaching device, and nonfiction is full of it.
The check can say "you wrote this six-word phrase five times"; only the
author knows whether that was the point. The cap exists because a
manuscript with a refrain would otherwise produce a hundred findings and
bury everything else.

## Re-running replaces, except what was dismissed

`replaceDeterministicFindings` deletes this manuscript's previous
deterministic findings and inserts the new set, in a transaction —
because the checks are a pure function of the current manuscript, and
showing an author a problem they already fixed is worse than useless.

Findings the author **dismissed** survive. A check they deliberately
overruled must not reappear on every run. That is the difference between
a tool that learns and one that nags.

## They cost nothing

Deterministic runs get their own `manuscript_review_runs` row with
`provider: "deterministic"`, and never touch the AI usage allowance. The
UI says so on the button: "Instant — no AI credits used."
