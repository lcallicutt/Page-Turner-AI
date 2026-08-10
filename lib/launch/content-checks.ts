/**
 * Deterministic content safeguards for launch copy. Pure functions, no
 * AI, no network. They flag; they never block or rewrite — the author
 * keeps editorial control with the warning visible. Tests assert on the
 * exact rules, so the rules live here as data.
 */

export interface ContentFlag {
  code: string;
  message: string;
}

/**
 * Review-request wording that risks crossing retailer review policies.
 * The product's standard is one sentence long: ask everyone for an
 * honest review, unconditionally, with nothing offered in return.
 */
export function checkReviewRequestText(text: string): ContentFlag[] {
  const flags: ContentFlag[] = [];
  const lower = text.toLowerCase();

  if (/positive review|good review|great review|glowing review/.test(lower)) {
    flags.push({
      code: "positive-review",
      message:
        'Asking for a "positive review" crosses retailer review policies. Ask for an honest review instead.',
    });
  }
  if (/(five|5)[- ]?star/.test(lower)) {
    flags.push({
      code: "five-star",
      message: 'Asking for a "five-star review" crosses retailer review policies.',
    });
  }
  if (
    /in exchange for|in return for|free gift|gift card|discount if|reward for|compensat/.test(
      lower,
    )
  ) {
    flags.push({
      code: "reward",
      message: "Offering anything in exchange for a review violates review policies.",
    });
  }
  if (/if you (enjoyed|liked|loved)|only if you/.test(lower)) {
    flags.push({
      code: "conditional",
      message:
        "Conditioning the request on satisfaction filters for positive reviews. Ask everyone, unconditionally.",
    });
  }
  if (
    /copy (and paste|the following|this review)|paste this review|you (can|could) say/.test(
      lower,
    )
  ) {
    flags.push({
      code: "supplied-text",
      message: "Supplying review text for readers to copy is not an honest review.",
    });
  }
  if (/anonymous(ly)? review/.test(lower)) {
    flags.push({
      code: "anonymity",
      message: "Do not make claims about review anonymity — retailer policies control that.",
    });
  }
  return flags;
}

/** Subject-line problems worth reviewing. Guidance, never a deliverability claim. */
export function checkSubjectLine(subject: string): ContentFlag[] {
  const flags: ContentFlag[] = [];
  const letters = subject.replace(/[^a-zA-Z]/g, "");
  const capitals = subject.replace(/[^A-Z]/g, "");
  if (letters.length >= 8 && capitals.length / letters.length > 0.6) {
    flags.push({
      code: "capitalization",
      message: "Mostly capital letters reads as shouting and often as spam.",
    });
  }
  if (/!{2,}|\?{2,}|(!\?|\?!)/.test(subject)) {
    flags.push({
      code: "punctuation",
      message: "Repeated punctuation reads as spam.",
    });
  }
  if (/\[(AUTHOR|LINK|NAME|PLACEHOLDER)/i.test(subject)) {
    flags.push({
      code: "placeholder",
      message: "A placeholder is still in this subject line.",
    });
  }
  if (/act now|last chance|final hours|expires|don't miss out|hurry/i.test(subject)) {
    flags.push({
      code: "urgency",
      message:
        "Urgency wording needs a real date behind it. If no real deadline exists, this is misleading.",
    });
  }
  if (/re:|fwd:/i.test(subject)) {
    flags.push({
      code: "fake-thread",
      message: 'Fake "Re:"/"Fwd:" prefixes are deceptive.',
    });
  }
  if (/100% free|guaranteed|risk[- ]free|make money|\$\$\$/i.test(subject)) {
    flags.push({
      code: "spam-phrase",
      message: "This phrasing is heavily associated with spam and unsupported claims.",
    });
  }
  return flags;
}
