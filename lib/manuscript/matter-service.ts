import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  backMatterItems,
  frontMatterItems,
  manuscripts,
  type BackMatterItem,
  type FrontMatterItem,
} from "@/db/schema";
import { sanitizeRichText } from "./rich-text";
import {
  DEFAULT_BACK_MATTER,
  DEFAULT_FRONT_MATTER,
  findBackTemplate,
  findFrontTemplate,
} from "./matter-templates";

/**
 * Front and back matter writes.
 *
 * Content goes through the same sanitizer chapters use, so there is one
 * grammar for the whole book and the renderers do not need a second
 * parser. Ownership is a WHERE predicate on every statement.
 *
 * Reordering is the fiddly part. `sort_order` is uniquely indexed per
 * manuscript, so a naive "swap two rows" update trips the constraint
 * halfway through. Moves therefore renumber the whole list inside one
 * transaction, which is both simpler to reason about and immune to the
 * gaps that accumulate when items are deleted.
 */

export type Matter = "front" | "back";

const tableFor = (matter: Matter) => (matter === "front" ? frontMatterItems : backMatterItems);

export async function listMatter(
  manuscriptId: string,
  userId: string,
  matter: Matter,
): Promise<(FrontMatterItem | BackMatterItem)[]> {
  const db = getDb();
  const table = tableFor(matter);
  return db
    .select()
    .from(table)
    .where(and(eq(table.manuscriptId, manuscriptId), eq(table.userId, userId)))
    .orderBy(asc(table.sortOrder)) as Promise<(FrontMatterItem | BackMatterItem)[]>;
}

export type AddMatterOutcome =
  { kind: "not-found" } | { kind: "duplicate" } | { kind: "added"; id: string };

/**
 * Add a page, seeded from its template.
 *
 * Refuses a duplicate of a single-instance type: two copyright pages is
 * never what anyone wanted, and the resulting book would have two. Custom
 * pages are exempt, because that is what "custom" is for.
 */
export async function addMatterItem(
  manuscriptId: string,
  projectId: string,
  userId: string,
  matter: Matter,
  itemType: string,
): Promise<AddMatterOutcome> {
  const template =
    matter === "front" ? findFrontTemplate(itemType) : findBackTemplate(itemType);
  if (!template && itemType !== "custom") return { kind: "not-found" };

  const db = getDb();
  const table = tableFor(matter);

  return db.transaction(async (tx) => {
    // Lock the manuscript so two concurrent adds cannot compute the same
    // next sort order and collide on the unique index.
    const [owned] = await tx
      .select({ id: manuscripts.id })
      .from(manuscripts)
      .where(and(eq(manuscripts.id, manuscriptId), eq(manuscripts.userId, userId)))
      .limit(1)
      .for("update");
    if (!owned) return { kind: "not-found" as const };

    if (itemType !== "custom") {
      const [existing] = await tx
        .select({ id: table.id })
        .from(table)
        .where(
          and(
            eq(table.manuscriptId, manuscriptId),
            eq(table.userId, userId),
            eq(table.itemType, itemType as never),
          ),
        )
        .limit(1);
      if (existing) return { kind: "duplicate" as const };
    }

    const [{ next }] = await tx
      .select({
        next: sql<number>`coalesce(max(${table.sortOrder}), -1) + 1`.mapWith(Number),
      })
      .from(table)
      .where(and(eq(table.manuscriptId, manuscriptId), eq(table.userId, userId)));

    const [row] = await tx
      .insert(table)
      .values({
        manuscriptId,
        projectId,
        userId,
        itemType: itemType as never,
        title: template?.title ?? "Custom Page",
        content: sanitizeRichText(template?.content ?? ""),
        sortOrder: next,
        isEnabled: true,
        includeInToc: template?.includeInToc ?? true,
      })
      .returning({ id: table.id });

    return { kind: "added" as const, id: row.id };
  });
}

export type UpdateMatterOutcome = "not-found" | "updated";

export async function updateMatterItem(
  itemId: string,
  userId: string,
  matter: Matter,
  fields: {
    title?: string;
    content?: string;
    isEnabled?: boolean;
    includeInToc?: boolean;
  },
): Promise<UpdateMatterOutcome> {
  const db = getDb();
  const table = tableFor(matter);

  const updated = await db
    .update(table)
    .set({
      ...(fields.title !== undefined ? { title: fields.title.trim() || "Untitled" } : {}),
      // Sanitized here, at the write path — never by the caller.
      ...(fields.content !== undefined ? { content: sanitizeRichText(fields.content) } : {}),
      ...(fields.isEnabled !== undefined ? { isEnabled: fields.isEnabled } : {}),
      ...(fields.includeInToc !== undefined ? { includeInToc: fields.includeInToc } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(table.id, itemId), eq(table.userId, userId)))
    .returning({ id: table.id });

  return updated.length > 0 ? "updated" : "not-found";
}

export async function deleteMatterItem(
  itemId: string,
  userId: string,
  matter: Matter,
): Promise<UpdateMatterOutcome> {
  const db = getDb();
  const table = tableFor(matter);

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ manuscriptId: table.manuscriptId })
      .from(table)
      .where(and(eq(table.id, itemId), eq(table.userId, userId)))
      .limit(1);
    if (!row) return "not-found" as const;

    await tx.delete(table).where(and(eq(table.id, itemId), eq(table.userId, userId)));
    await renumber(tx, table, row.manuscriptId, userId);
    return "updated" as const;
  });
}

export type MoveDirection = "up" | "down";

/**
 * Move a page one place up or down.
 *
 * Renumbers the whole list rather than swapping two rows. A swap would
 * momentarily give two rows the same sort_order, which the unique index
 * rejects; renumbering in one pass sidesteps that entirely and also
 * closes any gaps left by earlier deletions.
 */
export async function moveMatterItem(
  itemId: string,
  userId: string,
  matter: Matter,
  direction: MoveDirection,
): Promise<UpdateMatterOutcome> {
  const db = getDb();
  const table = tableFor(matter);

  return db.transaction(async (tx) => {
    const [item] = await tx
      .select({ id: table.id, manuscriptId: table.manuscriptId, sortOrder: table.sortOrder })
      .from(table)
      .where(and(eq(table.id, itemId), eq(table.userId, userId)))
      .limit(1);
    if (!item) return "not-found" as const;

    const all = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.manuscriptId, item.manuscriptId), eq(table.userId, userId)))
      .orderBy(asc(table.sortOrder))
      .for("update");

    const index = all.findIndex((row) => row.id === itemId);
    const target = direction === "up" ? index - 1 : index + 1;
    // Already at the end: succeed silently rather than erroring, because
    // the button being pressed at the boundary is normal.
    if (index === -1 || target < 0 || target >= all.length) return "updated" as const;

    const reordered = [...all];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

    await applyOrder(
      tx,
      table,
      reordered.map((row) => row.id),
      userId,
    );
    return "updated" as const;
  });
}

/**
 * Write a whole ordering at once.
 *
 * Two passes with a large offset in between. Assigning final positions
 * directly would collide with rows that still hold them; moving
 * everything out of range first guarantees no intermediate state violates
 * the unique index.
 */
async function applyOrder(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  table: ReturnType<typeof tableFor>,
  orderedIds: string[],
  userId: string,
): Promise<void> {
  const OFFSET = 100_000;
  for (const [index, id] of orderedIds.entries()) {
    await tx
      .update(table)
      .set({ sortOrder: OFFSET + index })
      .where(and(eq(table.id, id), eq(table.userId, userId)));
  }
  for (const [index, id] of orderedIds.entries()) {
    await tx
      .update(table)
      .set({ sortOrder: index, updatedAt: new Date() })
      .where(and(eq(table.id, id), eq(table.userId, userId)));
  }
}

async function renumber(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  table: ReturnType<typeof tableFor>,
  manuscriptId: string,
  userId: string,
): Promise<void> {
  const rows = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.manuscriptId, manuscriptId), eq(table.userId, userId)))
    .orderBy(asc(table.sortOrder));
  await applyOrder(
    tx,
    table,
    rows.map((row) => row.id),
    userId,
  );
}

/**
 * Give a new manuscript its conventional starting pages.
 *
 * A title page and copyright page, and an author bio at the back. Every
 * other page is opt-in, because a book with six empty enabled sections is
 * worse than one the author added deliberately.
 */
export async function seedDefaultMatter(
  manuscriptId: string,
  projectId: string,
  userId: string,
): Promise<void> {
  for (const itemType of DEFAULT_FRONT_MATTER) {
    await addMatterItem(manuscriptId, projectId, userId, "front", itemType);
  }
  for (const itemType of DEFAULT_BACK_MATTER) {
    await addMatterItem(manuscriptId, projectId, userId, "back", itemType);
  }
}
