import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

export const reviewWorkflowStatusEnum = pgEnum("review_workflow_status", [
  "draft",
  "ready",
  "active",
  "completed",
  "archived",
]);

/**
 * An honest-review-request workflow: who the author will ask, when, and
 * with what words. The default wording asks for an *honest* review, and
 * the author acknowledges the honesty standard before marking the
 * workflow ready.
 *
 * The product never: gates requests on satisfaction, targets only happy
 * readers, offers rewards for positive reviews, fabricates reviews,
 * writes review text for readers to copy, or submits anything to any
 * retailer. Risky wording is flagged (never silently rewritten) and the
 * author keeps editorial control — with the warning visible.
 */
export const reviewRequestWorkflows = pgTable(
  "review_request_workflows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    launchProfileId: uuid("launch_profile_id")
      .notNull()
      .references(() => launchProfiles.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workflowName: text("workflow_name").notNull(),
    /** Who is asked, e.g. "readers", "launch team", "newsletter". */
    audience: text("audience"),
    /** When to ask, in the author's words, e.g. "one week after launch". */
    timing: text("timing"),
    requestText: text("request_text").notNull().default(""),
    followUpText: text("follow_up_text"),
    thankYouText: text("thank_you_text"),
    /** Where the reader leaves the review — validated https-only. */
    destinationUrl: text("destination_url"),
    status: reviewWorkflowStatusEnum("status").notNull().default("draft"),
    /** 1 once the author acknowledged the honest-review standard. */
    honestyAcknowledged: integer("honesty_acknowledged").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("review_workflows_profile_idx").on(table.launchProfileId),
    index("review_workflows_project_idx").on(table.projectId),
    index("review_workflows_user_idx").on(table.userId),
  ],
);

export type ReviewRequestWorkflow = typeof reviewRequestWorkflows.$inferSelect;
export type NewReviewRequestWorkflow = typeof reviewRequestWorkflows.$inferInsert;
