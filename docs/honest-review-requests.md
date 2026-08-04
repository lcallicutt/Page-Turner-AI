# Honest Review Requests

The product's standard: **ask every reader for an honest review,
unconditionally, with nothing offered in return.**

The workflow (`/launch/reviews`, `review_request_workflows`) stores the
audience, timing, request/follow-up/thank-you texts, and destination
URL. Marking it ready requires the author's explicit honesty
acknowledgment.

Deterministic checks (`checkReviewRequestText`,
lib/launch/content-checks.ts) flag: "positive/five-star review" asks,
rewards or compensation, satisfaction-conditioned requests ("if you
enjoyed…"), supplied review text for readers to copy, and anonymity
claims. Flags are shown prominently and travel back from the save —
**the author keeps editorial control; nothing is silently rewritten,
and saving is never blocked**, because hiding the text would just move
it to another tool without the warning.

The same checks run over AI output on top of the model's own
`risk_flags`. The product never gates requests on satisfaction, targets
only happy readers, fabricates reviews, submits anything to a retailer,
or automates follow-up.
