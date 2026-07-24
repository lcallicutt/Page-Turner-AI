export type ResourceState = "available" | "locked" | "coming_soon";

export type ResourceDefinition = {
  key: string;
  name: string;
  description: string;
  type: string;
  state: ResourceState;
};

/**
 * The six Founder Bundle resources. Phase 1 ships these as placeholders;
 * later phases attach real content and AI-powered tools to each key.
 */
export const resources: ResourceDefinition[] = [
  {
    key: "ebook-planning-workbook",
    name: "Ebook Planning Workbook",
    description:
      "A structured workbook that walks you through defining your book's vision, audience, and promise before you write a word.",
    type: "Interactive workbook",
    state: "coming_soon",
  },
  {
    key: "canva-book-cover-pack",
    name: "Canva Book Cover Pack",
    description:
      "Professionally designed, editable Canva cover templates you can customize for your own title and brand.",
    type: "Template pack",
    state: "coming_soon",
  },
  {
    key: "ebook-launch-checklist",
    name: "Ebook Launch Checklist",
    description:
      "A step-by-step launch checklist covering everything from pre-launch buzz to post-launch follow-through.",
    type: "Checklist",
    state: "coming_soon",
  },
  {
    key: "kdp-publishing-checklist",
    name: "KDP Publishing Checklist",
    description:
      "Every step to get your finished ebook published on Amazon KDP, in the right order, with nothing missed.",
    type: "Checklist",
    state: "coming_soon",
  },
  {
    key: "email-launch-swipe-file",
    name: "Email Launch Swipe File",
    description:
      "Ready-to-adapt launch email templates for announcing your book — from first teaser to final call.",
    type: "Swipe file",
    state: "coming_soon",
  },
  {
    key: "social-media-launch-pack",
    name: "Social Media Launch Pack",
    description:
      "Post templates and prompts for promoting your book launch across your social channels.",
    type: "Template pack",
    state: "coming_soon",
  },
];
