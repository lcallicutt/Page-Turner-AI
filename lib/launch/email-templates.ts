/**
 * The seven-email launch sequence — Resource #5's backbone, as data.
 * Template bodies are starting points the author rewrites; every
 * bracketed token is something only the author can supply, and no
 * template contains a claim the author has not made.
 */

export const EMAIL_SEQUENCE_VERSION = "seven-email-v1";

export interface EmailMessageTemplate {
  messageKey: string;
  sequenceNumber: number;
  purpose: string;
  subjectStarter: string;
  bodyStarter: string;
  /** Whether the message is part of the core sequence or optional. */
  required: boolean;
}

export const SEVEN_EMAIL_SEQUENCE: EmailMessageTemplate[] = [
  {
    messageKey: "problem",
    sequenceNumber: 1,
    purpose: "The problem and why the book exists",
    subjectStarter: "The problem nobody talks about",
    bodyStarter:
      "Name the reader's problem in their own words.\n\nTell them why you couldn't stop thinking about it — and that you wrote a book about it.\n\nOne line on what's coming next.",
    required: true,
  },
  {
    messageKey: "author-story",
    sequenceNumber: 2,
    purpose: "The author story or behind-the-scenes message",
    subjectStarter: "Why I wrote this book",
    bodyStarter:
      "Your honest story: what you saw, what you tried, what made you write it down.\n\nBehind the scenes: one real detail from the writing.\n\nInvite a reply — what's their experience with this problem?",
    required: true,
  },
  {
    messageKey: "what-they-learn",
    sequenceNumber: 3,
    purpose: "What the reader will learn",
    subjectStarter: "What's inside the book",
    bodyStarter:
      "Three concrete things the reader will be able to do after reading.\n\nOne short excerpt or example (your own words from the manuscript).\n\nWhen it arrives: [AUTHOR: launch date].",
    required: true,
  },
  {
    messageKey: "reveal",
    sequenceNumber: 4,
    purpose: "Book reveal or cover reveal",
    subjectStarter: "First look",
    bodyStarter:
      "Show the cover (attach or link the image in your email tool).\n\nThe title, the promise, one sentence each.\n\nThe date, plainly: [AUTHOR: launch date].",
    required: true,
  },
  {
    messageKey: "launch-day",
    sequenceNumber: 5,
    purpose: "Launch announcement",
    subjectStarter: "It's here",
    bodyStarter:
      "The book is live: [LINK].\n\nWho it's for and what it delivers — two sentences.\n\nOne clear ask: get your copy today.",
    required: true,
  },
  {
    messageKey: "questions",
    sequenceNumber: 6,
    purpose: "Reader questions or objections",
    subjectStarter: "Is this book for you?",
    bodyStarter:
      "Answer the three questions readers actually ask before buying.\n\nBe honest about who it is NOT for.\n\nLink again: [LINK].",
    required: true,
  },
  {
    messageKey: "follow-up",
    sequenceNumber: 7,
    purpose: "Follow-up and honest-review request",
    subjectStarter: "A small favor (honest version)",
    bodyStarter:
      "Thank the people who bought it.\n\nAsk for an honest review — whatever they truly thought — and say why reviews help other readers decide.\n\nLink to the review page: [LINK].",
    required: true,
  },
];
