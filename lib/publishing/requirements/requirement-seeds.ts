import type { NewPublishingRequirementReference } from "@/db/schema";

/**
 * Seed requirement references.
 *
 * Only broadly stable, *structural* facts are seeded — "KDP has ebook and
 * paperback royalty options; the current terms are here" — never numeric
 * values that Amazon can change. Every seed points at an official
 * kdp.amazon.com or amazon.com help page, because a third-party blog is
 * not a source of truth for a retailer's own rules.
 *
 * Seeds start as `needs_review` with no verification date on purpose:
 * verification is a human act with a timestamp, and shipping seeds
 * pre-marked "verified" would fabricate exactly the confidence this
 * system exists to prevent. The update process is documented in
 * docs/requirement-references.md — edit here, bump `version`, re-seed.
 */
export const REQUIREMENT_SEEDS: Omit<
  NewPublishingRequirementReference,
  "id" | "createdAt" | "updatedAt"
>[] = [
  {
    requirementKey: "metadata.book-details",
    title: "KDP book details and metadata guidelines",
    category: "metadata",
    marketplace: "amazon.com",
    format: "all",
    summary:
      "Amazon publishes rules for titles, subtitles, series fields, and other metadata — including what may not appear in a title. Check the current guidelines before entering book details.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G201097560",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "metadata.ai-content-disclosure",
    title: "KDP content guidelines, including AI-generated content",
    category: "metadata",
    marketplace: "amazon.com",
    format: "all",
    summary:
      "Amazon's content guidelines describe when AI-generated content must be disclosed during publishing. The distinction between AI-generated and AI-assisted is Amazon's to define — read the current policy and decide how it applies to your book.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G200672390",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "description.guidelines",
    title: "Book description guidelines",
    category: "description",
    marketplace: "amazon.com",
    format: "all",
    summary:
      "Amazon restricts what a book description may contain — including reviews, quotes, and certain claims — and limits its length and formatting. Verify the current rules before finalizing yours.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G201189630",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "keywords.guidelines",
    title: "Keyword guidelines",
    category: "keywords",
    marketplace: "amazon.com",
    format: "all",
    summary:
      "Amazon documents how many keyword fields exist, what they may contain, and what is prohibited — such as other authors' names, misleading terms, and claims. The current rules live at the source.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G201298500",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "categories.browse",
    title: "Browse categories",
    category: "categories",
    marketplace: "amazon.com",
    format: "all",
    summary:
      "Category structures change under Amazon's control. Verify a category exists — and what it is called today — inside KDP or on this page before submission.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G200652170",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "files.ebook-manuscript",
    title: "Accepted ebook manuscript formats",
    category: "files",
    marketplace: "amazon.com",
    format: "ebook",
    summary:
      "Amazon lists the file formats it accepts for ebook manuscripts and how each converts. Check the current list before uploading — accepted formats have changed before.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G200634390",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "files.paperback-manuscript",
    title: "Paperback manuscript and cover requirements",
    category: "files",
    marketplace: "amazon.com",
    format: "paperback",
    summary:
      "Print files have requirements ebooks do not: trim size, bleed, margins, and a full cover with spine. Amazon's print setup pages carry the current numbers and a cover calculator.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G201834180",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "cover.ebook",
    title: "Ebook cover requirements",
    category: "cover",
    marketplace: "amazon.com",
    format: "ebook",
    summary:
      "Amazon documents the accepted cover dimensions, ratio, and formats for ebooks. Confirm the current figures before finalizing a cover.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G200645690",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "pricing.ebook-royalty",
    title: "Ebook royalty options and pricing",
    category: "pricing",
    marketplace: "amazon.com",
    format: "ebook",
    summary:
      "Ebook royalty rates, price bands, and delivery-cost rules are Amazon's terms and can change. The product's calculator is an estimate; the figure KDP shows at publish time is the real one.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G200644290",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "pricing.print-cost",
    title: "Paperback printing cost and royalty",
    category: "pricing",
    marketplace: "amazon.com",
    format: "paperback",
    summary:
      "Print royalties depend on printing cost, which depends on page count, ink, and trim size. Amazon publishes the formula and a calculator; verify there before settling a price.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G201834340",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "isbn.print",
    title: "ISBNs for print books",
    category: "isbn",
    marketplace: "amazon.com",
    format: "paperback",
    summary:
      "Print editions need an ISBN; Amazon offers a free one with conditions, or you can use your own with your own imprint. The tradeoffs and current terms are documented at the source.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G201834170",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
  {
    requirementKey: "account.tax-interview",
    title: "KDP account, tax interview, and payment setup",
    category: "account",
    marketplace: "amazon.com",
    format: "all",
    summary:
      "Publishing requires a KDP account with completed tax and banking information — entered directly into Amazon's forms, never into this product. Amazon documents the process.",
    officialSourceUrl: "https://kdp.amazon.com/en_US/help/topic/G201723090",
    verificationStatus: "needs_review",
    version: 1,
    isActive: true,
    notes: null,
    lastVerifiedAt: null,
  },
];
