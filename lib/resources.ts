export type ResourceState = "available" | "locked" | "coming_soon";

export type ResourceDefinition = {
  key: string;
  name: string;
  description: string;
  type: string;
  state: ResourceState;
  /** Where "View Resource" leads when the resource is available. */
  href?: string;
  /** Button wording when the resource opens an in-app experience. */
  actionLabel?: string;
};

/**
 * The six Founder Bundle resources. Resource #1 became the interactive
 * planning workbook in Phase 2; the rest arrive in later phases.
 */
export const resources: ResourceDefinition[] = [
  {
    key: "ebook-planning-workbook",
    name: "Ebook Planning Workbook",
    description:
      "A guided, interactive workbook that walks you through your book's vision, reader, positioning, writing plan, and chapter outline — and saves everything as you go.",
    type: "Interactive workbook",
    state: "available",
    href: "/dashboard/projects",
    actionLabel: "Open Workbook",
  },
  {
    // Described as what it actually is. The brief generator and the
    // published cover specifications are real and shipped; a claim to
    // bundled Canva template files would not be.
    key: "canva-book-cover-pack",
    name: "Book Cover Brief & Specs",
    description:
      "A cover brief built from what you have already written about your book, plus the ebook and print specifications a designer or a cover tool needs. Nothing in it is invented.",
    type: "Brief generator",
    state: "available",
    href: "/dashboard/resources/cover-brief",
    actionLabel: "Build My Cover Brief",
  },
  {
    key: "ebook-launch-checklist",
    name: "Ebook Launch Checklist",
    description:
      "A step-by-step launch checklist covering everything from pre-launch buzz to post-launch follow-through.",
    type: "Checklist",
    state: "available",
    href: "/dashboard/resources/ebook-launch-checklist",
    actionLabel: "Open the launch checklist",
  },
  {
    key: "kdp-publishing-checklist",
    name: "KDP Publishing Checklist",
    description:
      "Every step to get your finished ebook published on Amazon KDP, in the right order, with nothing missed — interactive, format-aware, and linked to official sources.",
    type: "Interactive checklist",
    state: "available",
    href: "/dashboard/resources/kdp-checklist",
    actionLabel: "Open the Checklist",
  },
  {
    key: "email-launch-swipe-file",
    name: "Email Launch Swipe File",
    description:
      "Ready-to-adapt launch email templates for announcing your book — from first teaser to final call.",
    type: "Swipe file",
    state: "available",
    href: "/dashboard/resources/email-launch-swipe-file",
    actionLabel: "Open the swipe file",
  },
  {
    key: "social-media-launch-pack",
    name: "Social Media Launch Pack",
    description:
      "Post templates and prompts for promoting your book launch across your social channels.",
    type: "Template pack",
    state: "available",
    href: "/dashboard/resources/social-media-launch-pack",
    actionLabel: "Open the launch pack",
  },
];

export const PLANNING_WORKBOOK_KEY = "ebook-planning-workbook";
