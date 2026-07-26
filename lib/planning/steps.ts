/**
 * The six planning steps, in order. This is the single source of truth for
 * step identity, ordering, routing, and progress weighting.
 */
export const PLANNING_STEPS = [
  {
    key: "book-vision",
    title: "Book Vision",
    description: "Why this book exists and what it changes for the reader.",
    weight: 20,
  },
  {
    key: "reader-avatar",
    title: "Reader Avatar",
    description: "Who you are writing for, as a specific person.",
    weight: 20,
  },
  {
    key: "positioning",
    title: "Book Positioning",
    description: "What makes your book different and worth trusting.",
    weight: 20,
  },
  {
    key: "writing-plan",
    title: "Writing Plan",
    description: "Your word-count targets and writing schedule.",
    weight: 15,
  },
  {
    key: "chapter-plan",
    title: "Chapter Planner",
    description: "The chapters that carry your reader through the book.",
    weight: 20,
  },
  {
    key: "plan-summary",
    title: "Review & Summary",
    description: "Confirm your plan and mark it complete.",
    weight: 5,
  },
] as const;

export type PlanningStepKey = (typeof PLANNING_STEPS)[number]["key"];

export const PLANNING_STEP_KEYS = PLANNING_STEPS.map((s) => s.key) as PlanningStepKey[];

export function getStepIndex(key: PlanningStepKey): number {
  return PLANNING_STEP_KEYS.indexOf(key);
}

export function getStep(key: PlanningStepKey) {
  return PLANNING_STEPS[getStepIndex(key)];
}

export function getNextStep(key: PlanningStepKey): PlanningStepKey | null {
  const next = PLANNING_STEP_KEYS[getStepIndex(key) + 1];
  return next ?? null;
}

export function getPreviousStep(key: PlanningStepKey): PlanningStepKey | null {
  const index = getStepIndex(key);
  return index > 0 ? PLANNING_STEP_KEYS[index - 1] : null;
}

export function isPlanningStepKey(value: unknown): value is PlanningStepKey {
  return typeof value === "string" && PLANNING_STEP_KEYS.includes(value as PlanningStepKey);
}
