import { z } from "zod";

/**
 * Shared field limits. Every free-text field is bounded so a malicious or
 * accidental payload cannot balloon a row.
 */
export const LIMITS = {
  title: 200,
  description: 2000,
  shortAnswer: 500,
  longAnswer: 5000,
  listItem: 300,
  listLength: 10,
} as const;

export const BOOK_TYPES = [
  { value: "nonfiction-ebook", label: "Nonfiction ebook" },
  { value: "business-guide", label: "Business guide" },
  { value: "how-to-guide", label: "How-to guide" },
  { value: "workbook", label: "Workbook" },
  { value: "self-help", label: "Self-help book" },
  { value: "faith-based", label: "Faith-based book" },
  { value: "memoir", label: "Memoir" },
  { value: "lead-magnet", label: "Lead magnet" },
  { value: "other", label: "Other" },
] as const;

export const PROJECT_STATUSES = [
  { value: "planning", label: "Planning" },
  { value: "outline", label: "Outline" },
  { value: "writing", label: "Writing" },
  { value: "editing", label: "Editing" },
  { value: "publishing", label: "Publishing" },
  { value: "launched", label: "Launched" },
  { value: "archived", label: "Archived" },
] as const;

export const bookTypeSchema = z.enum(BOOK_TYPES.map((t) => t.value));
export const projectStatusSchema = z.enum(PROJECT_STATUSES.map((s) => s.value));

export const projectTitleSchema = z
  .string()
  .trim()
  .min(1, "Give your book a working title.")
  .max(LIMITS.title, `Titles are limited to ${LIMITS.title} characters.`);

export const projectIdSchema = z.uuid("That project could not be found.");

/**
 * Lifecycle `status` is deliberately absent from both schemas. It is owned by
 * the server: creation always starts a project in `planning`, and archiving
 * is the only action that changes lifecycle state. Accepting it from the
 * client would let a project's status drift out of step with `archived_at`.
 */
export const createProjectSchema = z.object({
  title: projectTitleSchema,
  internalDescription: z
    .string()
    .trim()
    .max(LIMITS.description, `Keep the description under ${LIMITS.description} characters.`)
    .optional()
    .or(z.literal("")),
  bookType: bookTypeSchema,
});

export const updateProjectSchema = z.object({
  projectId: projectIdSchema,
  title: projectTitleSchema.optional(),
  internalDescription: z.string().trim().max(LIMITS.description).optional().or(z.literal("")),
  bookType: bookTypeSchema.optional(),
});

export const projectActionSchema = z.object({ projectId: projectIdSchema });

/**
 * Deletion is destructive and irreversible, so the user must type the exact
 * project title to confirm. The expected title is resolved server-side from
 * the owned project — never trusted from the client.
 */
export const deleteProjectSchema = z.object({
  projectId: projectIdSchema,
  confirmationTitle: z.string().trim().min(1, "Type the project title to confirm."),
});

export const duplicateProjectSchema = projectActionSchema;

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type DeleteProjectInput = z.infer<typeof deleteProjectSchema>;

export const PROJECT_SORT_OPTIONS = [
  { value: "recent", label: "Recently updated" },
  { value: "oldest", label: "Oldest" },
  { value: "title", label: "Title A–Z" },
  { value: "progress", label: "Highest progress" },
] as const;

export const projectSortSchema = z
  .enum(PROJECT_SORT_OPTIONS.map((o) => o.value))
  .catch("recent");

export type ProjectSort = z.infer<typeof projectSortSchema>;
