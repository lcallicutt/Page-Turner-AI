# Export Validation

`lib/exports/export-validation.ts`. Two phases, and both results are
stored in `export_validations`.

## Passing checks are recorded too

A validation report that lists only problems cannot answer **"was this
actually checked?"** — which is the question that matters when an author
is deciding whether to trust a file they are about to publish.

The export detail page shows failures first and passes behind a
disclosure, with a count of each.

## Before rendering

Cheap, and run before any bytes exist so a doomed export costs nothing:

| Check                      | Severity when it fails |
| -------------------------- | ---------------------- |
| Manuscript has chapters    | `blocking`             |
| Chapters have content      | `blocking` for final   |
| No unresolved placeholders | `blocking` for final   |
| Heading hierarchy is sane  | `warning`              |
| No duplicate TOC entries   | `warning`              |
| Page size within range     | `blocking` for print   |
| Margins within range       | `warning`              |
| No open blocking findings  | `blocking` for final   |

## After rendering

Run against the bytes that now exist, because "the renderer returned
something" is not the same as "the file is valid":

| Check             | What it proves                                   |
| ----------------- | ------------------------------------------------ |
| File is not empty | The renderer produced output                     |
| Magic bytes match | A DOCX starts `PK`; a PDF starts `%PDF`          |
| Size is plausible | A 200-byte "book" is a failure, not a short book |
| Checksum computed | The stored hash describes the stored file        |

## `canProceed`

```
canProceed(outcome, mode)
```

`final` stops on anything blocking. `draft` proceeds and reports. That
asymmetry is the whole point of having two modes: a draft is for looking
at, and refusing to produce one because chapter 7 is short would be
obstructive.

## Messages are safe text

`export_validations.message` is user-facing prose written by this code.
Library errors, database errors, and stack traces never reach it — they
are logged by name only, following the same rule as everywhere else in
the product (`docs/security.md`).

## No compliance guarantee

Validation checks the file PageTurner produced against the requirements
print and ebook services commonly publish. It cannot and does not promise
that any retailer will accept the result. Both the export pages and the
validation summary say so.
