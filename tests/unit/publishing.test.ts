import { describe, expect, it } from "vitest";

import {
  calculatePublishingCompletion,
  EMPTY_PUBLISHING_PROGRESS,
  isReadyForUpload,
  nextPublishingAction,
  PUBLISHING_WEIGHTS,
  type PublishingProgressState,
} from "@/lib/publishing/readiness";
import {
  estimateEbookRoyalty,
  estimatePrintRoyalty,
  PRICING_DISCLAIMERS,
} from "@/lib/publishing/pricing";
import { validateDescription } from "@/lib/publishing/description-validation";
import {
  CHECKLIST_DEFINITIONS,
  checklistForFormats,
} from "@/lib/publishing/checklist-definitions";
import { REQUIREMENT_SEEDS } from "@/lib/publishing/requirements/requirement-seeds";

const allDone: PublishingProgressState = Object.fromEntries(
  Object.keys(EMPTY_PUBLISHING_PROGRESS).map((key) => [key, true]),
) as never;

describe("publishing readiness model", () => {
  it("weights sum to exactly 1", () => {
    const total = Object.values(PUBLISHING_WEIGHTS).reduce((sum, w) => sum + w, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it("is zero before anything happens and 1 when everything is done", () => {
    expect(calculatePublishingCompletion(EMPTY_PUBLISHING_PROGRESS)).toBe(0);
    expect(calculatePublishingCompletion(allDone)).toBe(1);
  });

  it("ready-for-upload does not require post-upload work", () => {
    // A listing that is not live cannot be verified — requiring it would
    // make ready-for-upload unreachable.
    const prepared: PublishingProgressState = {
      ...EMPTY_PUBLISHING_PROGRESS,
      formatSelected: true,
      finalExportSelected: true,
      metadataComplete: true,
      descriptionApproved: true,
      filesVerified: true,
    };
    expect(isReadyForUpload(prepared, { printSelected: false })).toBe(true);
    expect(prepared.listingVerified).toBe(false);
  });

  it("print formats require an ISBN decision to be ready", () => {
    const prepared: PublishingProgressState = {
      ...EMPTY_PUBLISHING_PROGRESS,
      formatSelected: true,
      finalExportSelected: true,
      metadataComplete: true,
      descriptionApproved: true,
      filesVerified: true,
    };
    expect(isReadyForUpload(prepared, { printSelected: true })).toBe(false);
    expect(isReadyForUpload({ ...prepared, isbnDecided: true }, { printSelected: true })).toBe(
      true,
    );
  });

  it("the next action follows the journey in order", () => {
    expect(nextPublishingAction(EMPTY_PUBLISHING_PROGRESS, "/p").label).toMatch(/format/i);
    expect(
      nextPublishingAction({ ...EMPTY_PUBLISHING_PROGRESS, formatSelected: true }, "/p").label,
    ).toMatch(/export/i);
  });
});

describe("pricing estimator", () => {
  it("computes the ebook estimate transparently", () => {
    const estimate = estimateEbookRoyalty({
      listPrice: 9.99,
      royaltyRate: 0.7,
      deliveryCost: 0.1,
    });
    expect(estimate.estimatedRoyaltyAmount).toBeCloseTo(6.92, 2);
    expect(estimate.formula).toContain("royalty rate");
    expect(estimate.assumptions.listPrice).toBe(9.99);
    expect(estimate.calculationVersion).toBe("pricing-v1");
  });

  it("computes the print estimate and warns when print cost eats it", () => {
    const estimate = estimatePrintRoyalty({ listPrice: 4, royaltyRate: 0.6, printCost: 3.5 });
    expect(estimate.estimatedRoyaltyAmount).toBe(0);
    expect(estimate.warnings.length).toBeGreaterThan(0);
  });

  it("never presents itself as a guarantee", () => {
    const joined = PRICING_DISCLAIMERS.join(" ");
    expect(joined).toMatch(/estimates/i);
    expect(joined).toMatch(/verify/i);
  });
});

describe("description validation", () => {
  it("flags placeholders, review patterns, and bestseller claims", () => {
    const problems = validateDescription(
      'A [PLACEHOLDER] book. "Amazing!" - Amazon. This #1 bestseller guarantees results for everyone who reads it and then some more words to pad the length out to something respectable for the check.',
    );
    const joined = problems.join(" ");
    expect(joined).toMatch(/PLACEHOLDER/i);
    expect(joined).toMatch(/bestseller/i);
    expect(joined).toMatch(/guarantee/i);
  });

  it("passes an honest, ordinary description", () => {
    const honest =
      "The promotion came with a team and no script. This book hands first-time managers the exact words for the conversations nobody trains them for: feedback, delegation, and the one-to-one that people stop cancelling. You will learn how to open a hard conversation, how to delegate without hovering, and how to run a first 90 days you are proud of. Start with chapter one before your next one-to-one.";
    expect(validateDescription(honest)).toEqual([]);
  });
});

describe("checklist definitions", () => {
  it("filters format-specific items by selection", () => {
    const ebookOnly = checklistForFormats(["ebook"]);
    expect(ebookOnly.some((item) => item.key === "upload.page-breaks")).toBe(false);
    expect(ebookOnly.some((item) => item.key === "upload.toc")).toBe(true);
    const both = checklistForFormats(["ebook", "paperback"]);
    expect(both.some((item) => item.key === "upload.page-breaks")).toBe(true);
  });

  it("never asks for credentials or financial data", () => {
    const text = CHECKLIST_DEFINITIONS.map((item) => `${item.title} ${item.description ?? ""}`)
      .join(" ")
      .toLowerCase();
    expect(text).not.toMatch(/enter your (password|tax id|bank)/);
    // The account steps explicitly point at Amazon's own forms.
    expect(text).toContain("amazon's own forms");
  });
});

describe("requirement seeds", () => {
  it("every seed has an official amazon source URL", () => {
    for (const seed of REQUIREMENT_SEEDS) {
      expect(seed.officialSourceUrl).toMatch(/^https:\/\/(kdp\.)?amazon\.com\//);
      expect(seed.summary.length).toBeGreaterThan(20);
    }
  });

  it("no seed ships pre-verified", () => {
    // Verification is a human act with a timestamp; seeds must not fake it.
    for (const seed of REQUIREMENT_SEEDS) {
      expect(seed.verificationStatus).toBe("needs_review");
      expect(seed.lastVerifiedAt).toBeNull();
    }
  });

  it("no seed hardcodes an unstable numeric value", () => {
    for (const seed of REQUIREMENT_SEEDS) {
      expect(seed.summary).not.toMatch(/\d+\s*%|\$\d/);
    }
  });
});
