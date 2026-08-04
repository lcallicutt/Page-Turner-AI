# Launch Readiness

Computed only from saved rows by `deriveLaunchState`
(lib/launch/launch-service.ts) with weights in
`lib/launch/readiness.ts`. AI cannot set any of it; clients cannot
either.

## Preparation completion (feeds the final 10 project points)

Thirteen components, weights summing to 100:

| Component                                                            | Weight | Applicable               |
| -------------------------------------------------------------------- | ------ | ------------------------ |
| Strategy selected (type + goal)                                      | 8      | always                   |
| Timeline created                                                     | 10     | always                   |
| Checklist initialized                                                | 5      | always                   |
| Book & listing required tasks                                        | 10     | always                   |
| Launch assets required tasks                                         | 12     | always                   |
| Email campaign prepared                                              | 15     | email channel selected   |
| Social campaign prepared                                             | 15     | social channel selected  |
| Outreach prepared (incl. the always-applicable launch-team decision) | 8      | always*                  |
| Honest-review workflow prepared                                      | 5      | reviews channel selected |
| Launch-day tasks complete                                            | 5      | always                   |
| Post-launch tasks complete                                           | 4      | always                   |
| Results recorded (≥1 manual metric)                                  | 1      | always                   |
| Retrospective completed                                              | 2      | always                   |

Completion = achieved applicable weight / total applicable weight. A
non-applicable component leaves **both** sides of the fraction, so an
email-only launch reaches 100% of its own journey; nothing lets a
required, applicable item be skipped ("skipped" never counts as
complete). *The outreach component is always applicable because the
launch-team _decision_ applies to everyone; the contact/copy tasks
inside it are channel-gated and drop out on their own.

"Prepared" for email/social additionally requires at least one
approved current message/post — task self-reporting alone is not
enough. "Reviews prepared" requires a workflow with the honesty
acknowledgment and real request text.

## Ready to launch

Requires: strategy selected; a launch date (or evergreen); **zero open
blocking manuscript findings**; a primary sales/listing link; timeline
created; book-listing and assets required tasks complete; every
_selected_ channel prepared. Not required: post-launch work, a launch
team, every platform, paid ads, a preorder, a live listing to begin
planning, or any channel the author excluded (empty channels = a
deliberate minimal launch).

## Next action priority

Blocking manuscript findings → publishing gaps (unless the book is
already live) → strategy → date/timeline → link → listing tasks →
assets → selected channels in order (email, social, outreach, reviews)
→ launch day → post-launch → results → retrospective. Content creation
is never recommended over a true blocker.
