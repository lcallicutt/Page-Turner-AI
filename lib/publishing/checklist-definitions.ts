import type { PublishingFormat } from "@/db/schema";

/**
 * The interactive KDP checklist, as data.
 *
 * Seeded per project when publishing preparation starts, filtered by the
 * formats the author selected. `format: "all"` items always apply;
 * format-specific items are seeded only for selected formats, so an
 * ebook-only author never sees spine and bleed tasks presented as
 * required.
 *
 * The account section tracks *that a step was done* — never the data the
 * step involves. No task here may collect a tax ID, bank detail, or
 * credential, and the copy tells the author to enter those only into
 * Amazon's own forms.
 */

export interface ChecklistDefinition {
  key: string;
  section: ChecklistSection;
  title: string;
  description?: string;
  format: "all" | "ebook" | "paperback";
  requiredLevel: "required" | "recommended" | "optional" | "conditional";
  /** Links the item to a requirement reference by key. */
  requirementKey?: string;
}

export const CHECKLIST_SECTIONS = [
  { key: "prepare-files", title: "Prepare your files" },
  { key: "account", title: "KDP account setup" },
  { key: "book-details", title: "Book details" },
  { key: "upload", title: "Content upload" },
  { key: "pricing", title: "Pricing and distribution" },
  { key: "review", title: "Final review and submission" },
  { key: "post", title: "After publication" },
] as const;

export type ChecklistSection = (typeof CHECKLIST_SECTIONS)[number]["key"];

const d = (
  key: string,
  section: ChecklistSection,
  title: string,
  format: ChecklistDefinition["format"],
  requiredLevel: ChecklistDefinition["requiredLevel"],
  description?: string,
  requirementKey?: string,
): ChecklistDefinition => ({
  key,
  section,
  title,
  format,
  requiredLevel,
  description,
  requirementKey,
});

export const CHECKLIST_DEFINITIONS: ChecklistDefinition[] = [
  // --- Section 1: Prepare files -----------------------------------------
  d(
    "prepare.export-selected",
    "prepare-files",
    "Manuscript export selected",
    "all",
    "required",
    "Choose which export file you intend to upload, on the file readiness page.",
  ),
  d(
    "prepare.cover-selected",
    "prepare-files",
    "Cover file ready",
    "all",
    "required",
    "A finished cover file, checked against the cover checklist.",
  ),
  d(
    "prepare.description-approved",
    "prepare-files",
    "Book description approved",
    "all",
    "required",
  ),
  d("prepare.keywords", "prepare-files", "Keywords prepared", "all", "recommended"),
  d(
    "prepare.categories",
    "prepare-files",
    "Categories researched",
    "all",
    "recommended",
    undefined,
    "categories.browse",
  ),
  d("prepare.pricing", "prepare-files", "Pricing plan reviewed", "all", "recommended"),
  d(
    "prepare.isbn",
    "prepare-files",
    "ISBN decision recorded",
    "paperback",
    "required",
    undefined,
    "isbn.print",
  ),
  d(
    "prepare.copyright-reviewed",
    "prepare-files",
    "Copyright and edition details reviewed",
    "all",
    "recommended",
  ),

  // --- Section 2: KDP account setup -------------------------------------
  d(
    "account.created",
    "account",
    "KDP account created",
    "all",
    "required",
    "Created directly at kdp.amazon.com. This product never asks for your Amazon credentials.",
    "account.tax-interview",
  ),
  d(
    "account.identity",
    "account",
    "Identity and profile information reviewed",
    "all",
    "required",
  ),
  d(
    "account.tax",
    "account",
    "Tax information completed",
    "all",
    "required",
    "Completed inside Amazon's tax interview. Enter tax details only into Amazon's own forms — never here.",
  ),
  d(
    "account.banking",
    "account",
    "Banking information completed",
    "all",
    "required",
    "Entered inside KDP. This product never collects bank details.",
  ),
  d("account.imprint", "account", "Publisher or imprint reviewed", "all", "optional"),
  d(
    "account.security",
    "account",
    "Account security reviewed",
    "all",
    "recommended",
    "Two-step verification and a strong, unique password — managed in your Amazon account.",
  ),

  // --- Section 3: Book details -------------------------------------------
  d("details.language", "book-details", "Language entered", "all", "required"),
  d(
    "details.title",
    "book-details",
    "Title and subtitle entered",
    "all",
    "required",
    undefined,
    "metadata.book-details",
  ),
  d(
    "details.series",
    "book-details",
    "Series details entered",
    "all",
    "conditional",
    "Only if the book is part of a series.",
  ),
  d("details.edition", "book-details", "Edition number entered", "all", "conditional"),
  d("details.author", "book-details", "Author and contributors entered", "all", "required"),
  d(
    "details.description",
    "book-details",
    "Description pasted and formatted",
    "all",
    "required",
    undefined,
    "description.guidelines",
  ),
  d("details.rights", "book-details", "Publishing rights confirmed", "all", "required"),
  d(
    "details.keywords",
    "book-details",
    "Keywords entered",
    "all",
    "recommended",
    undefined,
    "keywords.guidelines",
  ),
  d(
    "details.categories",
    "book-details",
    "Categories chosen inside KDP",
    "all",
    "required",
    "Verify the category exists inside KDP at submission time — structures change.",
    "categories.browse",
  ),
  d("details.age-range", "book-details", "Reader-age settings reviewed", "all", "conditional"),
  d(
    "details.disclosures",
    "book-details",
    "Content disclosures answered",
    "all",
    "required",
    "Including Amazon's AI-content questions, answered per their current policy.",
    "metadata.ai-content-disclosure",
  ),

  // --- Section 4: Content upload ------------------------------------------
  d(
    "upload.manuscript",
    "upload",
    "Manuscript uploaded",
    "all",
    "required",
    undefined,
    "files.ebook-manuscript",
  ),
  d("upload.cover", "upload", "Cover uploaded", "all", "required"),
  d("upload.previewer", "upload", "Previewer opened", "all", "required"),
  d("upload.formatting", "upload", "Formatting reviewed in the previewer", "all", "required"),
  d("upload.toc", "upload", "Table of contents tested", "ebook", "required"),
  d(
    "upload.images",
    "upload",
    "Images reviewed",
    "all",
    "conditional",
    "Only if the book contains images.",
  ),
  d("upload.page-breaks", "upload", "Page breaks reviewed", "paperback", "required"),
  d("upload.blank-pages", "upload", "Blank pages reviewed", "paperback", "recommended"),
  d(
    "upload.display-issues",
    "upload",
    "Spelling and display issues reviewed",
    "all",
    "recommended",
  ),

  // --- Section 5: Pricing and distribution --------------------------------
  d("pricing.territories", "pricing", "Territories reviewed", "all", "required"),
  d("pricing.marketplace", "pricing", "Primary marketplace reviewed", "all", "required"),
  d(
    "pricing.royalty-option",
    "pricing",
    "Royalty option reviewed",
    "all",
    "required",
    undefined,
    "pricing.ebook-royalty",
  ),
  d("pricing.list-price", "pricing", "List price entered", "all", "required"),
  d("pricing.other-markets", "pricing", "Other-market prices reviewed", "all", "recommended"),
  d(
    "pricing.distribution",
    "pricing",
    "Distribution settings reviewed",
    "paperback",
    "recommended",
  ),
  d(
    "pricing.kdp-calculation",
    "pricing",
    "Price calculation verified inside KDP",
    "all",
    "required",
    "KDP's own royalty figure is the real one — the product's numbers are estimates.",
  ),

  // --- Section 6: Final review and submission ------------------------------
  d("review.metadata-match", "review", "Metadata matches the files", "all", "required"),
  d("review.description", "review", "Description approved", "all", "required"),
  d("review.cover", "review", "Cover approved", "all", "required"),
  d("review.preview", "review", "Preview approved", "all", "required"),
  d(
    "review.proof-decision",
    "review",
    "Proof decision recorded",
    "paperback",
    "recommended",
    "Order a printed proof, or record why not.",
  ),
  d("review.final-price", "review", "Final price approved", "all", "required"),
  d("review.submitted", "review", "Submission confirmed", "all", "required"),
  d(
    "review.status",
    "review",
    "Review status recorded",
    "all",
    "recommended",
    "KDP review times vary; record what Amazon told you.",
  ),

  // --- Section 7: After publication ----------------------------------------
  d("post.listing-found", "post", "Listing found on the store", "all", "required"),
  d("post.title-verified", "post", "Title verified on the listing", "all", "required"),
  d("post.subtitle-verified", "post", "Subtitle verified", "all", "conditional"),
  d("post.author-verified", "post", "Author name verified", "all", "required"),
  d("post.cover-verified", "post", "Cover verified", "all", "required"),
  d("post.description-verified", "post", "Description verified", "all", "required"),
  d("post.price-verified", "post", "Price verified", "all", "required"),
  d("post.format-verified", "post", "Format availability verified", "all", "required"),
  d("post.sample-verified", "post", "Look-inside sample verified", "ebook", "recommended"),
  d(
    "post.categories-reviewed",
    "post",
    "Categories reviewed on the listing",
    "all",
    "recommended",
  ),
  d("post.author-central", "post", "Author Central started", "all", "recommended"),
  d(
    "post.review-request",
    "post",
    "Honest review request prepared",
    "all",
    "recommended",
    "Neutral wording asking for an honest review — prepared for launch, never for positive-only requests.",
  ),
];

/** The items that apply to a given format selection. */
export function checklistForFormats(formats: PublishingFormat[]): ChecklistDefinition[] {
  return CHECKLIST_DEFINITIONS.filter(
    (item) => item.format === "all" || formats.includes(item.format as PublishingFormat),
  );
}

export const AUTHOR_CENTRAL_DEFINITIONS: { key: string; title: string }[] = [
  { key: "account-opened", title: "Author Central account opened" },
  { key: "identity-claimed", title: "Author identity claimed" },
  { key: "book-added", title: "Book added to your profile" },
  { key: "bio-added", title: "Author bio added" },
  { key: "photo-added", title: "Author photo added" },
  { key: "website-added", title: "Website added" },
  { key: "social-reviewed", title: "Social links reviewed" },
  { key: "description-reviewed", title: "Book description reviewed" },
  { key: "editorial-reviews", title: "Editorial reviews reviewed, where you have real ones" },
  { key: "events-media", title: "Events or media section reviewed" },
  { key: "follow-button", title: "Follow button checked" },
  { key: "international", title: "International profiles reviewed, where applicable" },
];
