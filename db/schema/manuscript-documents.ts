import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { manuscripts } from "./manuscripts";
import { projects } from "./projects";
import { users } from "./users";
import type { AssembledDocument } from "@/lib/manuscript/document-types";

/**
 * A generated snapshot of the whole manuscript, assembled for review,
 * preview, and export.
 *
 * **This is not a second source of truth.** Chapters and their current
 * versions remain canonical; a row here is a derived artefact stamped with
 * the checksum of the inputs that produced it. If the manuscript changes,
 * the checksum stops matching and the snapshot is stale — which is exactly
 * how preview invalidation and "your manuscript changed since this export"
 * are detected.
 *
 * Snapshots are kept rather than overwritten so an export can point at the
 * precise manuscript state it was rendered from, forever.
 */
export const manuscriptDocuments = pgTable(
  "manuscript_documents",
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
    /** Monotonic per manuscript. */
    documentVersion: integer("document_version").notNull(),
    /** The format-neutral document every renderer consumes. */
    contentStructure: jsonb("content_structure").$type<AssembledDocument>().notNull(),
    /** Flattened text, for word counts and deterministic checks. */
    plainTextContent: text("plain_text_content").notNull(),
    wordCount: integer("word_count").notNull().default(0),
    /**
     * Derived from the chapter ids, their current versions, and the
     * enabled matter — not from the rendered output. Two assemblies of the
     * same manuscript state produce the same checksum.
     */
    checksum: text("checksum").notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("manuscript_documents_manuscript_idx").on(table.manuscriptId, table.documentVersion),
    index("manuscript_documents_checksum_idx").on(table.manuscriptId, table.checksum),
    index("manuscript_documents_user_idx").on(table.userId),
  ],
);

export type ManuscriptDocument = typeof manuscriptDocuments.$inferSelect;
export type NewManuscriptDocument = typeof manuscriptDocuments.$inferInsert;
