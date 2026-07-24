import { z } from "zod";

/**
 * Validation for project creation/update. Used by the Phase 2 project
 * workflow; defined now so server actions and forms share one source of
 * truth from the start.
 */
export const projectTitleSchema = z
  .string()
  .trim()
  .min(1, "Give your book a working title.")
  .max(200, "Titles are limited to 200 characters.");

export const createProjectSchema = z.object({
  title: projectTitleSchema,
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
