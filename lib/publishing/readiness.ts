/**
 * The publishing-readiness model — documented here and in
 * docs/publishing-readiness.md, and computed only from saved rows.
 *
 * Three separate concepts, deliberately not collapsed into one number:
 *
 * 1. **Preparation progress** (0–1) — how much of the preparation work is
 *    done, weighted below. This feeds the project's 5 publishing points.
 * 2. **Ready for upload** — a boolean: every *required-for-upload* area
 *    is complete. A book can be 92% prepared and not ready, or ready
 *    while optional work remains. Live-listing verification and Author
 *    Central are explicitly NOT part of this — a listing that is not yet
 *    live cannot be verified, and requiring it would make "ready for
 *    upload" unreachable.
 * 3. **Published and verified** — the author recorded the listing live
 *    and completed the verification checklist.
 *
 * All inputs are derived server-side (`derivePublishingState`); a client
 * never supplies a readiness figure.
 */

export const PUBLISHING_WEIGHTS = {
  formatSelected: 0.05,
  finalExportSelected: 0.15,
  metadataComplete: 0.15,
  descriptionApproved: 0.1,
  keywordsSelected: 0.1,
  categoriesSelected: 0.1,
  pricingReviewed: 0.1,
  isbnDecided: 0.05,
  filesVerified: 0.1,
  checklistComplete: 0.05,
  proofReviewed: 0.03,
  listingVerified: 0.01,
  authorCentralComplete: 0.01,
} as const;

export interface PublishingProgressState {
  formatSelected: boolean;
  finalExportSelected: boolean;
  metadataComplete: boolean;
  descriptionApproved: boolean;
  keywordsSelected: boolean;
  categoriesSelected: boolean;
  pricingReviewed: boolean;
  isbnDecided: boolean;
  filesVerified: boolean;
  checklistComplete: boolean;
  proofReviewed: boolean;
  listingVerified: boolean;
  authorCentralComplete: boolean;
}

export const EMPTY_PUBLISHING_PROGRESS: PublishingProgressState = {
  formatSelected: false,
  finalExportSelected: false,
  metadataComplete: false,
  descriptionApproved: false,
  keywordsSelected: false,
  categoriesSelected: false,
  pricingReviewed: false,
  isbnDecided: false,
  filesVerified: false,
  checklistComplete: false,
  proofReviewed: false,
  listingVerified: false,
  authorCentralComplete: false,
};

/** Preparation progress, 0–1. */
export function calculatePublishingCompletion(state: PublishingProgressState): number {
  const w = PUBLISHING_WEIGHTS;
  return Math.min(
    (state.formatSelected ? w.formatSelected : 0) +
      (state.finalExportSelected ? w.finalExportSelected : 0) +
      (state.metadataComplete ? w.metadataComplete : 0) +
      (state.descriptionApproved ? w.descriptionApproved : 0) +
      (state.keywordsSelected ? w.keywordsSelected : 0) +
      (state.categoriesSelected ? w.categoriesSelected : 0) +
      (state.pricingReviewed ? w.pricingReviewed : 0) +
      (state.isbnDecided ? w.isbnDecided : 0) +
      (state.filesVerified ? w.filesVerified : 0) +
      (state.checklistComplete ? w.checklistComplete : 0) +
      (state.proofReviewed ? w.proofReviewed : 0) +
      (state.listingVerified ? w.listingVerified : 0) +
      (state.authorCentralComplete ? w.authorCentralComplete : 0),
    1,
  );
}

/**
 * Ready for upload: every area an upload actually needs. Proof, live
 * listing, and Author Central are post-upload work and excluded.
 * ISBN counts only when a print format is selected — ebooks may not
 * need one, and demanding a decision that does not apply blocks nothing
 * real.
 */
export function isReadyForUpload(
  state: PublishingProgressState,
  options: { printSelected: boolean },
): boolean {
  return (
    state.formatSelected &&
    state.finalExportSelected &&
    state.metadataComplete &&
    state.descriptionApproved &&
    state.filesVerified &&
    (!options.printSelected || state.isbnDecided)
  );
}

export function isPublishedAndVerified(state: PublishingProgressState): boolean {
  return state.listingVerified;
}

export interface ReadinessIssue {
  severity: "blocking" | "warning";
  message: string;
  href: string;
}

/**
 * The next most useful step, in journey order.
 *
 * An open blocking manuscript finding pre-empts every publishing task,
 * format selection included — it is deterministic and must be resolved
 * before anything downstream is worth doing. AI-only warnings never
 * reach here as a blocker: the AI output schema forbids
 * `severity: "blocking"` on findings the AI itself produced.
 */
export function nextPublishingAction(
  state: PublishingProgressState,
  base: string,
  options: { blockingFindingsCount?: number } = {},
): { label: string; href: string } {
  if ((options.blockingFindingsCount ?? 0) > 0) {
    return {
      label: "Resolve blocking manuscript issues",
      href: `${base}/manuscript/findings`,
    };
  }
  if (!state.formatSelected)
    return { label: "Select your publishing formats", href: `${base}/publishing` };
  if (!state.finalExportSelected)
    return { label: "Choose the export you will upload", href: `${base}/publishing/files` };
  if (!state.metadataComplete)
    return { label: "Complete your book metadata", href: `${base}/publishing/metadata` };
  if (!state.descriptionApproved)
    return {
      label: "Write and approve your description",
      href: `${base}/publishing/description`,
    };
  if (!state.keywordsSelected)
    return { label: "Choose your keywords", href: `${base}/publishing/keywords` };
  if (!state.categoriesSelected)
    return { label: "Research and select categories", href: `${base}/publishing/categories` };
  if (!state.pricingReviewed)
    return { label: "Review your pricing plan", href: `${base}/publishing/pricing` };
  if (!state.isbnDecided)
    return { label: "Record your ISBN decision", href: `${base}/publishing/isbn` };
  if (!state.filesVerified)
    return {
      label: "Verify your manuscript and cover files",
      href: `${base}/publishing/files`,
    };
  if (!state.checklistComplete)
    return {
      label: "Work through the KDP checklist",
      href: `${base}/publishing/kdp-checklist`,
    };
  if (!state.proofReviewed)
    return { label: "Review your preview or proof", href: `${base}/publishing/proof` };
  if (!state.listingVerified)
    return { label: "Verify your live listing", href: `${base}/publishing/live-listing` };
  if (!state.authorCentralComplete)
    return { label: "Complete Author Central", href: `${base}/publishing/author-central` };
  return { label: "Prepare your launch", href: base };
}
