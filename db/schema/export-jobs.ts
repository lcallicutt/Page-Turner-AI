import {
  bigint,
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { formatProfiles } from "./format-profiles";
import { manuscriptDocuments } from "./manuscript-documents";
import { manuscripts } from "./manuscripts";
import { projects } from "./projects";
import { users } from "./users";

export const exportTypeEnum = pgEnum("export_type", [
  "docx",
  "pdf",
  "manuscript-preview",
  "plain-text",
  "markdown",
]);

export const exportStatusEnum = pgEnum("export_status", [
  "queued",
  "processing",
  "completed",
  "failed",
  "expired",
  "deleted",
]);

export const exportValidationStatusEnum = pgEnum("export_validation_status", [
  "not_run",
  "passed",
  "warnings",
  "failed",
]);

/** Draft exports tolerate warnings; final exports do not. */
export const exportModeEnum = pgEnum("export_mode", ["draft", "final"]);

/**
 * One attempt to render the manuscript into a file.
 *
 * Rows are never overwritten. A regenerated export is a new row, so an
 * author who exported last week still has that file and can see it was
 * built from a manuscript state that has since moved on — which is what
 * `manuscript_document_id` is for. It pins the exact assembled snapshot,
 * not just "the manuscript".
 *
 * `file_reference` is a storage key, never a URL. Download URLs are minted
 * per request after an ownership check and are not stored anywhere.
 */
export const exportJobs = pgTable(
  "export_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    manuscriptId: uuid("manuscript_id")
      .notNull()
      .references(() => manuscripts.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exportType: exportTypeEnum("export_type").notNull(),
    exportMode: exportModeEnum("export_mode").notNull().default("draft"),
    status: exportStatusEnum("status").notNull().default("queued"),
    /** Kept if the profile is later deleted, so history stays readable. */
    formatProfileId: uuid("format_profile_id").references(() => formatProfiles.id, {
      onDelete: "set null",
    }),
    formatProfileName: text("format_profile_name"),
    /** The exact assembled snapshot this file was rendered from. */
    manuscriptDocumentId: uuid("manuscript_document_id").references(
      () => manuscriptDocuments.id,
      { onDelete: "set null" },
    ),
    /** Copied so "manuscript changed since export" survives snapshot cleanup. */
    manuscriptChecksum: text("manuscript_checksum"),
    fileName: text("file_name"),
    /** Opaque storage key. Never a public or predictable path. */
    fileReference: text("file_reference"),
    fileSize: bigint("file_size", { mode: "number" }),
    checksum: text("checksum"),
    validationStatus: exportValidationStatusEnum("validation_status")
      .notNull()
      .default("not_run"),
    validationSummary: text("validation_summary"),
    /** Our internal code. Never a provider or library message. */
    errorCode: text("error_code"),
    errorMessageSafe: text("error_message_safe"),
    /** Set when the file is deleted but the audit row is kept. */
    fileDeleted: boolean("file_deleted").notNull().default(false),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("export_jobs_manuscript_created_idx").on(table.manuscriptId, table.createdAt),
    index("export_jobs_user_created_idx").on(table.userId, table.createdAt),
    index("export_jobs_status_idx").on(table.status),
    index("export_jobs_project_idx").on(table.projectId),
  ],
);

export type ExportJob = typeof exportJobs.$inferSelect;
export type NewExportJob = typeof exportJobs.$inferInsert;
