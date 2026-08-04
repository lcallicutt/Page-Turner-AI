# Requirement References

`publishing_requirement_references` is the system that keeps unstable
Amazon rules out of the product's copy. Every place the UI mentions a
KDP requirement reads a row and renders it with the official source URL,
the last-verified date, and a warning when it is unverified or outdated.

## Rules

- **Official sources only** — kdp.amazon.com or amazon.com help pages.
  Never a blog, never a forum, never a course.
- **Seeds ship unverified.** `needs_review`, no date. Verification is a
  human act: an operator opens the source, confirms the summary still
  holds, and stamps the row.
- **No unstable numbers without provenance.** A royalty percentage or a
  file-size limit may only be stored with its source and verification
  date. The seeds store none at all — rates are author-entered inputs.
- **Rows are global**, not user-owned: requirements are facts about a
  retailer.

## The update process

There is deliberately no admin UI. To update a requirement:

1. Edit `lib/publishing/requirements/requirement-seeds.ts` — change the
   summary or URL, bump `version`.
2. The old (key, version) row stays; `seedRequirementReferences()`
   inserts the new version on next run and never overwrites existing
   rows (they may carry an operator's verification).
3. Deactivate superseded rows by setting `is_active` false via a
   migration or operator SQL.
4. Review like any code change.

`requirementNeedsWarning()` decides when the UI shows the
confirm-at-source warning: any row not both `verified` and dated.
