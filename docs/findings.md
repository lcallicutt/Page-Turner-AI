# Findings

A finding is a **note, not an edit** — with one explicit exception. The
"apply this suggestion" button on the findings page calls
`applyFindingSuggestion`, the single path by which review output reaches
a chapter, and it only runs because the author pressed it. Everything
else in `lib/manuscript/findings-service.ts` records decisions.

## Applying a suggestion

The order is the safety:

1. Finding and chapter both resolved with the owner's id.
2. The quoted passage must still be in the chapter **verbatim**. If the
   author edited it since the review — or the quotation spans an emphasis
   boundary — nothing changes and they are told the text has moved.
   Applying a suggestion to text that changed rewrites the wrong
   sentence.
3. The write goes through `writeChapterContent` with the version that was
   read: snapshot first, re-sanitize, recount words, and an approved
   chapter returns to draft.
4. Only then is the finding marked `accepted` — or `edited`, when the
   author changed the suggestion before applying it.

The replacement text is entity-escaped before insertion and re-sanitized
by the write path, so text handed over as text can never become markup.
The author can also edit the suggestion inline before applying, which is
what makes "almost right" one keystroke from applied.

## The lifecycle

```
open → accepted | edited | resolved | dismissed
```

Small on purpose. `accepted` and `edited` record _how_ the author dealt
with it; both mean they acted. `dismissed` means they decided it was not
a problem — which, for a book full of deliberate repetition or a personal
anecdote a model misread, is a completely normal outcome.

Reopening is always possible.

## Severity

`info | low | medium | high | blocking`.

Only `blocking` stops a final export, and only deterministic checks can
produce it (`docs/deterministic-checks.md`). A review tool that refused
to let someone publish over a "medium" stylistic note would be worse than
useless.

## Detection method

`deterministic | ai | user`, shown in the UI, because it changes how much
weight a finding deserves. A deterministic check found something that is
definitely there. An AI review found something it _believes_ is there —
and its own confidence figure is shown next to it, with a plain note that
it can be wrong.

## `requiresAuthorJudgment`

Set whenever the right answer depends on the author's intent, their
facts, or their life:

- Repeated phrasing, which is often deliberate teaching.
- Any factual claim, because the tool cannot verify facts.
- Anything about the author's own story.

Rendered as a "Your call" badge. It is not a hedge — it is the honest
statement that the tool has reached the edge of what it can know.

## Quoted text is rendered as text

The findings page shows `originalText` and `suggestedText` inside plain
`<p>` elements with `whitespace-pre-wrap`. A finding quotes the
manuscript, and the manuscript is data. Nothing here interpolates it into
markup.

## Counts

`manuscripts.unresolvedFindingCount` is refreshed by `refreshCount` after
every write, so the review workspace and the dashboards do not each
recount. It is derived, never authoritative — `countFindings` recomputes
from rows whenever an exact figure matters.

## Review runs

`manuscript_review_runs` exists mainly so the author can see **what was
actually reviewed**: which lens, which chapters (`chapterScope`), how
many passes (`batchCount`), and whether it finished (`status`, which
includes `partial`).

The review workspace's "Recent checks" card shows scope and pass count
for exactly this reason.
