import { index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { launchProfiles } from "./launch-profiles";
import { projects } from "./projects";
import { users } from "./users";

export const launchAssetStatusEnum = pgEnum("launch_asset_status", [
  "missing",
  "planned",
  "drafting",
  "ready",
  "approved",
  "outdated",
  "not_applicable",
]);

/**
 * One launch asset — a cover, a graphic, a bio, a link. An asset is a
 * *tracking record*: a URL or a completion state is enough, no file
 * upload is required. `external_url` is a link the author supplies
 * (validated https-only, never fetched server-side);
 * `storage_reference` is an opaque key into the private export storage
 * when an actual file exists — never a public URL.
 *
 * `asset_type` and `platform` are open vocabularies validated at the
 * edge (Zod), not enums, because authors add custom asset kinds.
 */
export const launchAssets = pgTable(
  "launch_assets",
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
    /** e.g. ebook_cover, author_bio, sales_page, cover_reveal_graphic, custom. */
    assetType: text("asset_type").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    status: launchAssetStatusEnum("status").notNull().default("planned"),
    externalUrl: text("external_url"),
    storageReference: text("storage_reference"),
    /** e.g. png, pdf, text, url. A label, not a validation. */
    format: text("format"),
    /** Which platform the asset targets, when platform-specific. */
    platform: text("platform"),
    versionLabel: text("version_label"),
    /** Which campaign/moment needs it, e.g. "cover_reveal", "launch_day". */
    requiredFor: text("required_for"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("launch_assets_profile_idx").on(table.launchProfileId),
    index("launch_assets_project_idx").on(table.projectId),
    index("launch_assets_user_idx").on(table.userId),
    index("launch_assets_status_idx").on(table.status),
  ],
);

export type LaunchAsset = typeof launchAssets.$inferSelect;
export type NewLaunchAsset = typeof launchAssets.$inferInsert;
