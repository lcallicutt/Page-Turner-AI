/**
 * The pricing estimator — transparent on purpose.
 *
 * Every result carries the formula it used, the inputs it used, and a
 * calculation version, and the words "estimate" travel with the number
 * everywhere it is shown. Actual KDP royalties are computed by Amazon
 * from their current terms at publish time; nothing here is a promise,
 * financial advice, or a substitute for the figure KDP shows.
 *
 * The rates and costs are **inputs the author enters**, not constants
 * this file knows. Hardcoding "70%" here would be exactly the unstable-
 * rule hardcoding the requirement-reference system exists to prevent —
 * the pricing page shows the official source link beside the form
 * instead.
 */

export const PRICING_CALCULATION_VERSION = "pricing-v1";

export interface EbookEstimateInput {
  listPrice: number;
  /** 0-1, as the author entered it from KDP's current terms. */
  royaltyRate: number;
  /** Per-unit delivery cost estimate, in the list currency. */
  deliveryCost: number;
}

export interface PrintEstimateInput {
  listPrice: number;
  royaltyRate: number;
  /** Per-unit printing cost estimate from KDP's calculator. */
  printCost: number;
}

export interface RoyaltyEstimate {
  estimatedRoyaltyAmount: number;
  /** Human-readable, shown beside the number. */
  formula: string;
  assumptions: Record<string, number>;
  calculationVersion: string;
  warnings: string[];
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function estimateEbookRoyalty(input: EbookEstimateInput): RoyaltyEstimate {
  const amount = round2(input.royaltyRate * (input.listPrice - input.deliveryCost));
  const warnings: string[] = [];
  if (amount < 0) {
    warnings.push(
      "The delivery cost estimate exceeds the list price at this royalty rate.",
    );
  }
  return {
    estimatedRoyaltyAmount: Math.max(0, amount),
    formula: "royalty rate × (list price − estimated delivery cost)",
    assumptions: {
      listPrice: input.listPrice,
      royaltyRate: input.royaltyRate,
      deliveryCost: input.deliveryCost,
    },
    calculationVersion: PRICING_CALCULATION_VERSION,
    warnings,
  };
}

export function estimatePrintRoyalty(input: PrintEstimateInput): RoyaltyEstimate {
  const amount = round2(input.royaltyRate * input.listPrice - input.printCost);
  const warnings: string[] = [];
  if (amount <= 0) {
    warnings.push(
      "At this price the estimated printing cost consumes the royalty. KDP will not accept a price below its minimum for your book.",
    );
  }
  return {
    estimatedRoyaltyAmount: Math.max(0, amount),
    formula: "royalty rate × list price − estimated printing cost",
    assumptions: {
      listPrice: input.listPrice,
      royaltyRate: input.royaltyRate,
      printCost: input.printCost,
    },
    calculationVersion: PRICING_CALCULATION_VERSION,
    warnings,
  };
}

/** The disclaimers every pricing surface shows. Data, so tests can assert them. */
export const PRICING_DISCLAIMERS = [
  "These are estimates, not KDP's calculation. Verify the real figure inside KDP before publishing.",
  "Delivery and printing costs change and vary by marketplace.",
  "Currency conversion may affect results in other marketplaces.",
  "Tax is not included unless you modeled it yourself.",
] as const;
