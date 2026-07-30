# Manuscript Assembly

`lib/manuscript/assemble-manuscript.ts` is the single place a collection
of chapter rows becomes a book. Preview, the DOCX renderer, the PDF
renderer, the deterministic checks, and the AI review all read its
output, and **none of them re-reads the database**. That is what stops
them disagreeing about what the manuscript contains.

## The shape

`lib/manuscript/document-types.ts` defines it:

```
AssembledDocument
  metadata   title, subtitle, author, generatedAt, checksum
  sections   DocumentSection[]   front matter → chapters → back matter
  toc        TocEntry[]
  wordCount
```

A `DocumentSection` carries `blocks: BlockNode[]`, and a `BlockNode` is
one of five kinds: `heading`, `paragraph`, `quote`, `list`,
`page-break`. Leaves are `TextRun`s — text with optional bold, italic,
or an absolute `http(s)` href.

Five block kinds cover everything the chapter editor's seven-tag grammar
can produce. Keeping the set small keeps every renderer's `switch`
exhaustive, so TypeScript catches a missing case rather than a book
silently losing its lists.

## Three properties

### Ownership is enforced here, not by callers

Every query inside `assembleManuscript` carries the owner's user id.
Assembling someone else's manuscript returns `null`, which is
indistinguishable from a manuscript that does not exist. A caller cannot
forget the check, because the check is not theirs to make.

### It never throws on bad content

A chapter with malformed markup, or with no current version, produces an
`AssemblyIssue` and an empty section. A manuscript with one broken
chapter should still be reviewable — that is precisely the moment the
author most needs to see what is wrong.

Issues carry a severity. Only `blocking` stops a final export.

### No formatting decisions live here

No fonts, no margins, no page sizes. Those belong to a format profile
that a renderer applies to this structure. Nudging a line height must not
mean re-reading every chapter of a book.

## The checksum

`computeManuscriptChecksum` hashes the **inputs**, not the output:
chapter ids with their version numbers, matter items with their
`updatedAt`, the title, and the subtitle — sorted, so ordering noise
cannot change the hash.

Hashing inputs rather than the rendered document means the checksum is
stable across a renderer change and still moves the moment the author
edits anything. Export rows copy it, so "your manuscript has changed
since this file was made" survives the snapshot row being pruned.

## The table of contents

`buildTableOfContents` walks the sections and disambiguates duplicate
anchor ids via `claimId`, so two chapters called "Introduction" produce
two distinct links rather than one link that goes to the wrong place.
`findDuplicateTocTitles` reports the duplication as an issue anyway,
because two identically-named chapters is usually a mistake worth
knowing about.

`pageNumber` is `null` here. Only a paginating renderer knows page
numbers, and a reflowable ebook has none at all.

## The author name

`extractAuthorName` reads the title page's "by …" line. When there is no
title page, or no such line, it returns `null` rather than guessing from
the account. A pen name, a business name, and a legal name are three
different decisions, and only the author knows which belongs on the
cover of this book.

Downstream, `null` means the field is omitted from document metadata
entirely — which is why the PDF renderer spreads its `info` keys
conditionally rather than writing `Author: undefined`.
