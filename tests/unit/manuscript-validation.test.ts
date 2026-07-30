import { describe, expect, it } from "vitest";

import {
  MANUSCRIPT_LIMITS,
  applyEditSchema,
  chapterBriefSchema,
  editSelectionSchema,
  linkSourceSchema,
  restoreChapterVersionSchema,
  saveChapterSchema,
  sourceSchema,
  writingProfileSchema,
} from "@/lib/validations/manuscript";
import { GENERATION_KINDS, generationWeight } from "@/lib/ai/types";

const UUID = "11111111-1111-4111-8111-111111111111";

/**
 * The validation layer is where "never trust the client" is actually
 * enforced. These tests are the record of what a payload is *not* allowed
 * to assert.
 */
describe("no payload can assert identity, ownership, or a total", () => {
  const schemas = {
    saveChapter: saveChapterSchema,
    brief: chapterBriefSchema,
    source: sourceSchema,
    profile: writingProfileSchema,
    edit: editSelectionSchema,
    link: linkSourceSchema,
    applyEdit: applyEditSchema,
  };

  it("strips a client-supplied user id", () => {
    // Zod object schemas drop unknown keys, so a userId in the payload
    // never reaches the query — the server derives it from the session.
    const parsed = saveChapterSchema.safeParse({
      chapterId: UUID,
      expectedVersion: 0,
      title: "Chapter",
      content: "<p>x</p>",
      userId: "someone-elses-id",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect("userId" in parsed.data).toBe(false);
  });

  it("strips a client-supplied word count", () => {
    const parsed = saveChapterSchema.safeParse({
      chapterId: UUID,
      expectedVersion: 0,
      title: "Chapter",
      content: "<p>one two</p>",
      wordCount: 999_999,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect("wordCount" in parsed.data).toBe(false);
  });

  it("strips a client-supplied approval status", () => {
    const parsed = saveChapterSchema.safeParse({
      chapterId: UUID,
      expectedVersion: 0,
      title: "Chapter",
      content: "<p>x</p>",
      status: "approved",
      approvedAt: new Date().toISOString(),
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect("status" in parsed.data).toBe(false);
      expect("approvedAt" in parsed.data).toBe(false);
    }
  });

  it("declares no user, ownership, or access field anywhere", () => {
    for (const [name, schema] of Object.entries(schemas)) {
      const shape = Object.keys(
        (schema as unknown as { shape: Record<string, unknown> }).shape ?? {},
      );
      for (const forbidden of ["userId", "ownerId", "accessLevel", "wordCount", "isApproved"]) {
        expect(shape, `${name} schema`).not.toContain(forbidden);
      }
    }
  });
});

describe("ids must be well-formed", () => {
  it("rejects a non-uuid chapter id", () => {
    expect(
      saveChapterSchema.safeParse({
        chapterId: "1 OR 1=1",
        expectedVersion: 0,
        title: "x",
        content: "",
      }).success,
    ).toBe(false);
  });

  it("rejects a non-uuid source id", () => {
    expect(linkSourceSchema.safeParse({ chapterId: UUID, sourceId: "../../etc" }).success).toBe(
      false,
    );
  });

  it("rejects a version that is zero or negative", () => {
    expect(restoreChapterVersionSchema.safeParse({ chapterId: UUID, version: 0 }).success).toBe(
      false,
    );
    expect(
      restoreChapterVersionSchema.safeParse({ chapterId: UUID, version: -1 }).success,
    ).toBe(false);
  });
});

describe("every free-text field is bounded", () => {
  it("rejects an over-long chapter body", () => {
    expect(
      saveChapterSchema.safeParse({
        chapterId: UUID,
        expectedVersion: 0,
        title: "x",
        content: "a".repeat(MANUSCRIPT_LIMITS.content + 1),
      }).success,
    ).toBe(false);
  });

  it("rejects an over-long selection", () => {
    // A selection is for a passage; anything larger is chapter generation.
    expect(
      editSelectionSchema.safeParse({
        chapterId: UUID,
        action: "rewrite",
        selection: "a".repeat(MANUSCRIPT_LIMITS.selection + 1),
      }).success,
    ).toBe(false);
  });

  it("rejects an empty selection", () => {
    expect(
      editSelectionSchema.safeParse({ chapterId: UUID, action: "rewrite", selection: "   " })
        .success,
    ).toBe(false);
  });

  it("rejects an over-long source", () => {
    expect(
      sourceSchema.safeParse({
        projectId: UUID,
        title: "x",
        sourceType: "note",
        content: "a".repeat(MANUSCRIPT_LIMITS.sourceContent + 1),
      }).success,
    ).toBe(false);
  });

  it("caps the number of entries in a brief list", () => {
    expect(
      chapterBriefSchema.safeParse({
        chapterId: UUID,
        keyPoints: Array.from({ length: MANUSCRIPT_LIMITS.briefListLength + 1 }, () => "x"),
      }).success,
    ).toBe(false);
  });

  it("caps the length of each entry in a brief list", () => {
    expect(
      chapterBriefSchema.safeParse({
        chapterId: UUID,
        keyPoints: ["a".repeat(MANUSCRIPT_LIMITS.briefListItem + 1)],
      }).success,
    ).toBe(false);
  });

  it("rejects instructions longer than the cap", () => {
    expect(
      editSelectionSchema.safeParse({
        chapterId: UUID,
        action: "rewrite",
        selection: "x",
        instructions: "a".repeat(MANUSCRIPT_LIMITS.instructions + 1),
      }).success,
    ).toBe(false);
  });
});

describe("enumerated fields reject anything unlisted", () => {
  it("rejects an unknown edit action", () => {
    expect(
      editSelectionSchema.safeParse({
        chapterId: UUID,
        action: "delete-everything",
        selection: "x",
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown source type", () => {
    expect(
      sourceSchema.safeParse({
        projectId: UUID,
        title: "x",
        sourceType: "confidential-dossier",
        content: "y",
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown writing-voice choice", () => {
    expect(
      writingProfileSchema.safeParse({
        projectId: UUID,
        person: "fourth",
        formality: "conversational",
        humor: "light",
        storytelling: "light",
        dataUse: "light",
        readingLevel: "general",
        useExamples: true,
        useAnalogies: true,
        useActionPrompts: true,
        defaultChapterWordTarget: 2000,
      }).success,
    ).toBe(false);
  });

  it("offers no field for imitating a named author", () => {
    const shape = Object.keys(
      (writingProfileSchema as unknown as { shape: Record<string, unknown> }).shape,
    );
    // The feature is kept out of scope by giving it nowhere to live.
    for (const field of shape) {
      expect(field.toLowerCase()).not.toContain("author");
      expect(field.toLowerCase()).not.toContain("imitate");
      expect(field.toLowerCase()).not.toContain("styleof");
    }
  });
});

describe("word targets are sanity-bounded", () => {
  it("rejects an absurd chapter target", () => {
    for (const target of [0, 1, 99, 50_001, 1_000_000]) {
      expect(
        chapterBriefSchema.safeParse({ chapterId: UUID, targetWordCount: target }).success,
        `target ${target}`,
      ).toBe(false);
    }
  });

  it("accepts a sensible one", () => {
    expect(
      chapterBriefSchema.safeParse({ chapterId: UUID, targetWordCount: 2500 }).success,
    ).toBe(true);
  });

  it("treats a missing target as no target rather than zero", () => {
    const parsed = chapterBriefSchema.safeParse({ chapterId: UUID, targetWordCount: null });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.targetWordCount).toBeNull();
  });
});

describe("generation weights", () => {
  it("classifies every generation kind", () => {
    // A new kind with no weight would silently fall out of the usage
    // breakdown; the type is satisfied only if all of them are covered.
    for (const kind of GENERATION_KINDS) {
      expect(generationWeight(kind)).toBeTruthy();
    }
  });

  it("separates a whole chapter from a one-sentence tweak", () => {
    expect(generationWeight("chapter-draft-generation")).toBe("chapter");
    expect(generationWeight("chapter-section-generation")).toBe("section");
    expect(generationWeight("grammar-improvement")).toBe("small-edit");
    expect(generationWeight("outline")).toBe("planning");
  });
});
