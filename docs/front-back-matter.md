# Front and Back Matter

The pages before chapter one and after the last one.
`lib/manuscript/matter-templates.ts` supplies the starting drafts;
`lib/manuscript/matter-service.ts` stores them.

## Templates are drafts, never finished pages

Every template is written with `[BRACKETS]` the author fills in, and the
UI says so. Nothing is prefilled from the account — the name on a title
page is a decision (pen name, business name, legal name), not a lookup.

Unresolved brackets are exactly what the deterministic placeholder check
looks for, so a matter page the author never edited blocks a _final_
export rather than shipping with `[YOUR NAME]` in it.

## The legal boundary

Two templates touch law: the copyright page and the disclaimer. The rules
are absolute.

- The wording is generic and plain.
- Both carry an explicit "this is a starting template, not legal advice"
  notice, surfaced above the editor.
- **No template claims a copyright has been registered.** Registration is
  a specific legal act; printing "Registered with the U.S. Copyright
  Office" in a book where it never happened is a false statement the
  author would be publishing under their own name.
- The front-matter page states plainly that copyright exists in what you
  write from the moment you write it, and that a copyright page states a
  claim rather than creating one.
- Nothing offers a fair-use conclusion. Fair use is fact-specific and
  decided by courts.

`DISCLAIMER_TEMPLATES` offers seven categories (general information,
health, financial, legal, professional results, personal experience,
affiliate). Each is deliberately mild: a disclaimer that over-promises
protection is worse than a short honest one, and none of them can account
for the author's jurisdiction.

## Two things the product will not write

**The author bio.** No credential, award, client count, or result is ever
suggested or filled in. The template's guidance says so, and the
back-matter page repeats it. This is where a first-time author is most
tempted to invent, and the tool must not help.

**References.** Citations are entered by the author. A plausible-looking
source that does not exist is worse than no source at all, and a
generated bibliography is exactly the kind of thing that looks right
until someone checks it.

## The review request asks for an honest review

`reader-review-request` asks readers for an _honest_ review, never a
positive one. Soliciting positive reviews breaks most retailers' rules,
and the template does not offer wording that does it.

## Ordering

`sort_order` is uniquely indexed per manuscript, so a naive "swap two
rows" update trips the constraint halfway through. Moves renumber the
whole list inside one transaction, in two passes with an offset — simpler
to reason about and immune to the gaps that accumulate as items are
deleted.

The UI provides move-up and move-down buttons rather than relying on
drag-and-drop, because buttons work with a keyboard, a screen reader, and
a touch screen.

## Duplicates

Adding a second copyright page is refused. Two copyright pages is never
what anyone wanted, and the resulting book would have two. Custom pages
are exempt, which is what "custom" is for.

## Saving is explicit

Chapters autosave; matter pages do not. They are short, edited rarely,
and legally tinged — an author who opens the copyright page to read it
should be able to close it again without having silently rewritten
anything.
