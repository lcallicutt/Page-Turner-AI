/**
 * Starting templates for front and back matter.
 *
 * These are *drafts to edit*, never finished pages. Two of them touch law
 * — the copyright page and the disclaimer — and the rule there is
 * absolute: the templates use plain, generic wording, they are labelled
 * as starting points rather than legal advice, and nothing in them
 * asserts a fact about the author that the author did not supply.
 *
 * In particular, no template claims a copyright has been *registered*.
 * Registration is a specific legal act; printing "Registered with the
 * U.S. Copyright Office" in a book where it never happened is a false
 * statement the author would be publishing under their own name.
 */

export interface MatterTemplate {
  itemType: string;
  title: string;
  /** Rich text in the stored subset, with [BRACKETS] the author fills in. */
  content: string;
  includeInToc: boolean;
  /** Shown above the editor. */
  guidance: string;
  /** Set when the content needs an explicit "not legal advice" notice. */
  legalNotice?: string;
}

const NOT_LEGAL_ADVICE =
  "This is a starting template, not legal advice. Read it, change anything that is not true for your book, and take professional advice if your situation needs it.";

export const FRONT_MATTER_TEMPLATES: MatterTemplate[] = [
  {
    itemType: "title-page",
    title: "Title Page",
    content:
      "<h2>[BOOK TITLE]</h2><p>[SUBTITLE]</p><p>by [YOUR NAME]</p><p>[IMPRINT OR BUSINESS NAME]</p>",
    includeInToc: false,
    guidance:
      "The first page a reader sees. Use the name you want on the cover — a pen name is fine, and nothing here is filled in from your account.",
  },
  {
    itemType: "copyright",
    title: "Copyright",
    content:
      "<p>Copyright © [YEAR] [COPYRIGHT OWNER]</p>" +
      "<p>All rights reserved. No part of this book may be reproduced or transmitted in any form without written permission from the author, except for brief quotations in a review.</p>" +
      "<p>[EDITION, e.g. First edition]</p>" +
      "<p>[PUBLISHER OR IMPRINT]</p>" +
      "<p>[WEBSITE]</p>" +
      "<p>ISBN: [ISBN, if you have one]</p>",
    includeInToc: false,
    guidance:
      "A conventional copyright page. Copyright exists automatically when you write something — this page states your claim, it does not create it.",
    legalNotice: NOT_LEGAL_ADVICE,
  },
  {
    itemType: "dedication",
    title: "Dedication",
    content: "<p>[Who this book is for.]</p>",
    includeInToc: false,
    guidance: "A line or two, in your own words.",
  },
  {
    itemType: "epigraph",
    title: "Epigraph",
    content: "<p>[Your quotation]</p><p>— [Who said it]</p>",
    includeInToc: false,
    guidance:
      "A short quotation to open the book. Use something you wrote, something in the public domain, or something you have permission to use — and attribute it exactly as the source does. Nothing here is generated for you.",
  },
  {
    itemType: "disclaimer",
    title: "Disclaimer",
    content: "<p>[Choose a disclaimer type below, then edit the wording.]</p>",
    includeInToc: false,
    guidance:
      "Sets expectations about what your book does and does not promise. Pick the closest starting point and make it yours.",
    legalNotice: NOT_LEGAL_ADVICE,
  },
  {
    itemType: "foreword",
    title: "Foreword",
    content: "<p>[A foreword is written by someone else. Paste theirs here.]</p>",
    includeInToc: true,
    guidance:
      "Written by someone other than you, usually someone whose endorsement carries weight. Only add one if a real person actually wrote it.",
  },
  {
    itemType: "preface",
    title: "Preface",
    content: "<p>[Why you wrote this book, in your own voice.]</p>",
    includeInToc: true,
    guidance: "Your own account of why this book exists and who it is for.",
  },
  {
    itemType: "introduction",
    title: "Introduction",
    content: "<p>[What the reader will get, and how to use the book.]</p>",
    includeInToc: true,
    guidance: "Where the reader decides whether to keep going. Earn it.",
  },
  {
    itemType: "acknowledgments",
    title: "Acknowledgments",
    content: "<p>[Who helped, and how.]</p>",
    includeInToc: false,
    guidance: "Real people only — this is not a page to invent endorsements on.",
  },
];

export const BACK_MATTER_TEMPLATES: MatterTemplate[] = [
  {
    itemType: "conclusion",
    title: "Conclusion",
    content: "<p>[What it all adds up to, and what the reader does next.]</p>",
    includeInToc: true,
    guidance: "Land the book. Consolidate rather than summarize mechanically.",
  },
  {
    itemType: "action-plan",
    title: "Action Plan",
    content:
      "<p>[A short, ordered plan the reader can start this week.]</p><ol><li>[First step]</li><li>[Second step]</li></ol>",
    includeInToc: true,
    guidance: "The most-used page in many nonfiction books. Keep it specific.",
  },
  {
    itemType: "resources",
    title: "Resources",
    content: "<ul><li>[Resource — what it is and why it helps]</li></ul>",
    includeInToc: true,
    guidance: "Things you actually use and can vouch for.",
  },
  {
    itemType: "glossary",
    title: "Glossary",
    content: "<p><strong>[Term]</strong> — [Definition]</p>",
    includeInToc: true,
    guidance: "Worth adding if your book coins terms or uses jargon.",
  },
  {
    itemType: "notes",
    title: "Notes",
    content: "<p>[Chapter — note]</p>",
    includeInToc: true,
    guidance: "Asides and clarifications that would interrupt the chapters.",
  },
  {
    itemType: "references",
    title: "References",
    content: "<p>[Author. <em>Title</em>. Publisher, Year.]</p>",
    includeInToc: true,
    guidance:
      "List only sources you actually used. Enter each one yourself — references are never generated, because a plausible-looking citation that does not exist is worse than none.",
  },
  {
    itemType: "author-bio",
    title: "About the Author",
    content:
      "<p>[Your name] [what you do and who you help].</p>" +
      "<p>[Relevant background — only what is true and yours.]</p>" +
      "<p>[Website or where to find you]</p>",
    includeInToc: true,
    guidance:
      "Written in third person by convention. Only claims you can stand behind: no credentials, awards, client counts, or results are ever suggested for you.",
  },
  {
    itemType: "about-business",
    title: "About the Business",
    content: "<p>[What your business does and who it serves.]</p>",
    includeInToc: true,
    guidance: "Useful when the book is a lead magnet for your work.",
  },
  {
    itemType: "call-to-action",
    title: "What's Next",
    content:
      "<p>[The one thing you want the reader to do now.]</p><p>[Where to go: link, offer, or next step.]</p>",
    includeInToc: true,
    guidance: "One clear ask. Two competing asks means neither happens.",
  },
  {
    itemType: "reader-review-request",
    title: "A Request",
    content:
      "<p>If this book was useful, an honest review would help other readers decide whether it is right for them.</p>" +
      "<p>[Where to leave one]</p>",
    includeInToc: false,
    guidance:
      "Ask for an honest review. Asking specifically for positive reviews breaks most retailers' rules and is not something this will write for you.",
  },
  {
    itemType: "next-steps",
    title: "Next Steps",
    content: "<p>[Where the reader goes from here.]</p>",
    includeInToc: true,
    guidance: "A short bridge to whatever you offer beyond the book.",
  },
];

/**
 * Disclaimer starting points by category.
 *
 * Each is deliberately mild and generic. A disclaimer that over-promises
 * protection is worse than a short honest one, and none of these can
 * account for the author's jurisdiction or situation.
 */
export const DISCLAIMER_TEMPLATES: { key: string; label: string; content: string }[] = [
  {
    key: "general",
    label: "General information",
    content:
      "<p>This book is for general information only. It reflects the author's own experience and opinions at the time of writing. Every reader's situation is different, and results will vary.</p>",
  },
  {
    key: "business",
    label: "Business",
    content:
      "<p>This book describes approaches the author has used in their own work. It is not business, legal, or tax advice, and no particular outcome is promised. Consider taking professional advice before acting on anything here.</p>",
  },
  {
    key: "educational",
    label: "Educational",
    content:
      "<p>This book is intended as educational material. It is a starting point for learning rather than a complete treatment of the subject.</p>",
  },
  {
    key: "health",
    label: "Health and wellness",
    content:
      "<p>This book is for general information and is not medical advice. It is not a substitute for consulting a qualified health professional, and nothing here should be used to diagnose or treat any condition. Speak to your doctor before making changes to your health routine.</p>",
  },
  {
    key: "financial",
    label: "Financial education",
    content:
      "<p>This book is educational and is not financial, investment, or tax advice. The author is not acting as your adviser. Investments carry risk, past results do not predict future ones, and you should consider professional advice for your own circumstances.</p>",
  },
  {
    key: "faith",
    label: "Faith-based",
    content:
      "<p>This book reflects the author's own faith perspective and personal convictions. It is offered as encouragement rather than as doctrine or professional counsel.</p>",
  },
  {
    key: "memoir",
    label: "Memoir",
    content:
      "<p>This is a work of memoir. It reflects the author's recollection of events as they remember them. Some names and identifying details have been changed, and conversations are recalled rather than transcribed.</p>",
  },
];

export function findFrontTemplate(itemType: string): MatterTemplate | null {
  return FRONT_MATTER_TEMPLATES.find((t) => t.itemType === itemType) ?? null;
}

export function findBackTemplate(itemType: string): MatterTemplate | null {
  return BACK_MATTER_TEMPLATES.find((t) => t.itemType === itemType) ?? null;
}

/** The pages a new manuscript starts with. Everything else is opt-in. */
export const DEFAULT_FRONT_MATTER = ["title-page", "copyright"];
export const DEFAULT_BACK_MATTER = ["author-bio"];
