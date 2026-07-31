# Find and Replace

`lib/manuscript/find-replace.ts`. The riskiest write in the product: one
confirmation can change every chapter of a book. Everything about its
design follows from that.

## Plain text only — no regex

An author who types `.` meaning a full stop and silently matches every
character in their manuscript is a catastrophe, and no amount of "advanced
mode" labelling prevents it. The search string is escaped before it
becomes a pattern.

"Whole words" uses lookarounds rather than `\b`, because `\b` does not
treat a hyphen or an apostrophe as a boundary the way an author expects —
without it, a search for "book" matches inside "e-book".

## Preview, then confirm

`previewReplacement` is pure: it reads, counts, and returns context
samples. It writes nothing.

`applyReplacement` takes an explicit `chapterIds` array, required and
non-empty, plus `confirmedOccurrences`. The author confirms a **concrete
list they saw**, never a scope the server re-derives. That is what stops
a chapter which gained a match between preview and apply from being
changed without anyone seeing it.

The client enforces the same thing from the other side: editing either
term invalidates the preview and disables the apply button. Without that,
an author could preview "colour", edit the box to "color", and apply a
scope that was never shown to them.

## Matching runs on plain text; replacement runs between tags

The preview searches the **plain text** of each chapter, so a match
cannot land inside a tag name and the counts an author sees are counts of
words they wrote.

`replaceInRichText` splits the stored HTML on `/(<[^>]*>)/g` and searches
only the text between tags. Replacing across the whole HTML string would
let a search for `p` rewrite every paragraph tag — the kind of bug that
destroys a manuscript in one click.

## Every changed chapter is recoverable

Each chapter is written through `writeChapterContent`, which snapshots a
version first. Chapters are written **individually rather than in one
transaction**, deliberately:

- Wrapping twenty version-snapshotting writes in a single transaction
  would hold row locks across the whole book while the author waits.
- A partial application is recoverable — every changed chapter has its
  own version to restore from. A lock timeout halfway through one giant
  transaction leaves nothing.

No version token is sent. The author confirmed a scope and the preview
showed them what was there; a stale-version rejection mid-run would leave
the book half-replaced with no explanation.

## An approved chapter goes back to draft

An approval describes text that no longer exists. A changed chapter
returns to `drafted` and must be re-approved, and the UI warns before the
author confirms.

## Matter pages are opt-in

Front and back matter are searched only when the author ticks the scope
boxes — replacing a term across the book should not silently rewrite the
copyright page. Matter matches are listed and confirmed by id exactly
like chapters.

Matter pages have **no version history**, and the UI says so: the preview
is the confirmation. Disabled pages are not in the book, so they are not
in the search.

## Case preservation

`preserveCase` matches the replacement to the original's shape for
all-caps and leading-capital matches, so replacing "ebook" with "e-book"
also fixes "Ebook" at the start of a sentence without a second pass.
