import {
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { exportJobs } from "./export-jobs";
import { manuscripts } from "./manuscripts";
import { projects } from "./projects";
import { users } from "./users";

export const validationTypeEnum = pgEnum("validation_type", [
  "missing-chapter",
  "empty-content",
  "invalid-heading",
  "broken-internal-link",
  "missing-font",
  "malformed-document",
  "unresolved-placeholder",
  "invalid-page-size",
  "invalid-margin",
  "table-overflow",
  "image-overflow",
  "duplicate-toc-entry",
  "missing-export-file",
  "checksum-mismatch",
  "blocking-finding",
  "empty-file",
  "invalid-archive",
  "wrong-file-type",
  "other",
]);

/** How much a failed check matters. Only `blocking` stops a final export. */
export const validationSeverityEnum = pgEnum("validation_severity", [
  "info",
  "warning",
  "blocking",
]);

/**
 * One check performed on an export, before or after rendering.
 *
 * Both passing and failing checks are recorded. A validation report that
 * only lists problems cannot answer "was this actually checked?", which is
 * the question that matters when an author is deciding whether to trust a
 * file they are about to publish.
 */
export const exportValidations = pgTable(
  "export_validations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    exportJobId: uuid("export_job_id")
      .notNull()
      .references(() => exportJobs.id, { onDelete: "cascade" }),
    manuscriptId: uuid("manuscript_id")
      .notNull()
      .references(() => manuscripts.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    validationType: validationTypeEnum("validation_type").notNull(),
    severity: validationSeverityEnum("severity").notNull().default("warning"),
    /** Safe, user-facing text. Never a library or database message. */
    message: text("message").notNull(),
    locationReference: text("location_reference"),
    passed: boolean("passed").notNull(),
    /** "pre" before rendering, "post" after the file exists. */
    phase: text("phase").notNull().default("pre"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("export_validations_job_idx").on(table.exportJobId),
    index("export_validations_user_idx").on(table.userId),
    index("export_validations_manuscript_idx").on(table.manuscriptId),
  ],
);

export type ExportValidation = typeof exportValidations.$inferSelect;
export type NewExportValidation = typeof exportValidations.$inferInsert;
