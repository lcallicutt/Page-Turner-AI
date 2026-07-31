# Formatting Profiles and Preview

A format profile is a saved set of typography and layout choices, applied
_to_ the assembled document by a renderer. One profile per project.

## Presets first

`lib/exports/format-presets.ts` ships five:

| Preset                 | For   | Notes                                        |
| ---------------------- | ----- | -------------------------------------------- |
| `clean-ebook`          | Ebook | Reflowable, no page geometry, linked TOC     |
| `professional-guide`   | Print | 6×9, the default for nonfiction              |
| `workbook`             | Print | 8.5×11, generous spacing for written answers |
| `minimal-nonfiction`   | Ebook | Sparse, typography-led                       |
| `standard-print-draft` | Print | 5.5×8.5, conservative margins                |

Presets exist because the important decision — ebook or print — is one
most first-time authors do not know they are making:

- A **reflowable ebook has no pages.** The reader's device decides where
  breaks fall, so margins, page numbers, and running headers are
  meaningless in it. `clean-ebook` sets `pageWidth`/`pageHeight` to
  `null`, and the formatting UI hides page geometry entirely when a
  profile is reflowable.
- A **print interior needs a wider inside margin**, because binding
  swallows the inner edge. Every print preset has
  `insideMargin > outsideMargin`.

Picking "Clean Ebook" or "Standard Print Draft" settles all of that
without the author needing to know any of it.

## Fonts are a fixed list

`lib/exports/fonts.ts` exposes only the PDF base-14 faces, mapped to
`serif-default`, `sans-default`, and `mono-default`. Free-text font names
are not accepted.

A profile naming a font that exists only on the author's laptop would
render one way in preview and another way — or not at all — in the
exported file. `resolveFont` falls back rather than throwing, so a
profile carrying an unknown name still produces a document.

## No KDP compliance claim

Trim sizes and margins that match common print-on-demand requirements are
offered, and export validation checks against them. Nothing claims a
retailer will accept a file. Requirements change, and only the retailer
can accept anything — the formatting page and the export pages both say
so plainly.

## The preview

`components/review/document-preview.tsx` renders from the assembled
document's **typed blocks**, not from stored HTML. Text runs become React
children, which are escaped, and emphasis becomes elements. There is no
`dangerouslySetInnerHTML` in the preview, and there must not be: this is
the page that displays whatever an author pasted and whatever a model
produced.

It is an approximation and says so on the page. A browser is not a
typesetting engine: order, headings, and what is included are exact; line
breaks, page breaks, and page counts will differ from the exported file.

For a paged profile the preview draws proportional sheets — margins
expressed as a percentage of page width, and the page itself as an aspect
ratio — so it stays honest at any screen size. For a reflowable profile
it renders as continuous text, because that is what the format is.

Only the first few sections are rendered, with a note saying how many
there are. Rendering an entire book into the DOM to look at chapter one
is a page that never loads.

## Running headers are real

"Include running headers" is wired into both renderers, not merely
stored. The PDF writes the header in the same buffered pass as page
numbers; the DOCX uses a section header with Word's own first-page
distinction, so the title page stays clean in both. The text is the
profile's `headerStyle`, falling back to the book title — which is what a
reader expects a running header to say. A footer text field is
deliberately not offered: page numbers own the footer, and two things
fighting over it is how headers end up overprinting folios.

## Marking progress

Saving a profile or applying a preset sets `formattingStatus` to
`preview_ready`, which is what the editing-progress model reads for both
its "formatting configured" and "previewed" flags. Previewing is a read;
tracking it separately would mean writing to the database on every page
view.
