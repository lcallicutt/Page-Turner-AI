# Findings

A finding is a **note, not an edit**. Nothing in
`lib/manuscript/findings-service.ts` writes to a chapter. Accepting a
suggestion happens through the ordinary chapter save, with its version
check intact, in the chapter editor.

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
