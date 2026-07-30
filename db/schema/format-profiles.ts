import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { users } from "./users";

/** Standard trim sizes, plus a custom escape hatch. */
export const trimSizeEnum = pgEnum("trim_size", [
  "ebook-reflowable",
  "5x8",
  "5.25x8",
  "5.5x8.5",
  "6x9",
  "7x10",
  "8.5x11",
  "a4",
  "custom",
]);

/** What happens at the top of a chapter. */
export const chapterStartStyleEnum = pgEnum("chapter_start_style", [
  "continuous",
  "new-page",
  "new-right-page",
]);

export const alignmentEnum = pgEnum("text_alignment", ["left", "center", "right"]);

export const pageNumberPositionEnum = pgEnum("page_number_position", [
  "none",
  "bottom-center",
  "bottom-outside",
  "top-outside",
]);

/**
 * A saved set of typography and layout choices.
 *
 * Fonts are named from a fixed, runtime-available list rather than being
 * free text (see lib/exports/fonts.ts). A profile that names a font only
 * installed on someone's laptop would render one way in preview and
 * another way — or not at all — in an export.
 *
 * Nothing here claims KDP compliance. Trim sizes and margins that *match*
 * common KDP requirements are offered, and export validation checks them,
 * but Amazon's requirements change and only Amazon can accept a file.
 */
export const formatProfiles = pgTable(
  "format_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null for a reusable profile the author keeps across books. */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    profileName: text("profile_name").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    /** Which preset this started from, for the UI to show. */
    presetKey: text("preset_key"),

    trimSize: trimSizeEnum("trim_size").notNull().default("6x9"),
    /** Points (1/72 inch). Null for reflowable ebooks, which have no page. */
    pageWidth: real("page_width"),
    pageHeight: real("page_height"),
    topMargin: real("top_margin").notNull().default(72),
    bottomMargin: real("bottom_margin").notNull().default(72),
    /** Gutter side — wider on print, where binding eats the inner edge. */
    insideMargin: real("inside_margin").notNull().default(90),
    outsideMargin: real("outside_margin").notNull().default(72),

    bodyFontFamily: text("body_font_family").notNull().default("serif-default"),
    headingFontFamily: text("heading_font_family").notNull().default("sans-default"),
    bodyFontSize: real("body_font_size").notNull().default(11),
    lineHeight: real("line_height").notNull().default(1.45),
    paragraphSpacing: real("paragraph_spacing").notNull().default(0),
    paragraphIndent: real("paragraph_indent").notNull().default(18),

    chapterStartStyle: chapterStartStyleEnum("chapter_start_style")
      .notNull()
      .default("new-page"),
    chapterTitleAlignment: alignmentEnum("chapter_title_alignment").notNull().default("left"),
    pageNumberPosition: pageNumberPositionEnum("page_number_position")
      .notNull()
      .default("bottom-center"),
    pageNumberStart: integer("page_number_start").notNull().default(1),
    headerStyle: text("header_style"),
    footerStyle: text("footer_style"),

    widowOrphanControl: boolean("widow_orphan_control").notNull().default(true),
    includeRunningHeaders: boolean("include_running_headers").notNull().default(false),
    includeTableOfContents: boolean("include_table_of_contents").notNull().default(true),
    includeHyperlinks: boolean("include_hyperlinks").notNull().default(true),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("format_profiles_user_idx").on(table.userId),
    index("format_profiles_project_idx").on(table.projectId),
  ],
);

export type FormatProfile = typeof formatProfiles.$inferSelect;
export type NewFormatProfile = typeof formatProfiles.$inferInsert;
