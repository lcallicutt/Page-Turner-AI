import { describe, expect, it } from "vitest";

import {
  buildCoverBrief,
  coverBriefToText,
  COVER_HONESTY_RULES,
  COVER_PRINCIPLES,
} from "@/lib/cover-brief";
import type { BookPlan, Project } from "@/db/schema";

/**
 * The cover brief is deterministic on purpose, and these tests exist to
 * keep it that way. The failure mode they guard against is a brief that
 * *looks* complete because something filled the gaps — which is exactly
 * what an author would carry to a designer and treat as fact.
 */

const project = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Working Title",
  selectedTitle: null,
  selectedSubtitle: null,
} as unknown as Project;

const titled = {
  ...project,
  selectedTitle: "The First 90 Days of Managing",
  selectedSubtitle: "Scripts for the conversations nobody trains you for",
} as unknown as Project;

const emptyPlan = {} as unknown as BookPlan;

const fullPlan = {
  readerOccupation: "Newly promoted team leads",
  readerAgeRange: "28-40",
  readerExperienceLevel: "First management role",
  primaryProblem: "They avoid the hard conversation until it becomes a crisis.",
  readerBiggestChallenge: "Giving feedback without damaging the relationship",
  coreBookPromise: "Run your first team without guessing.",
  uniqueAngle: "Scripts, not theory.",
  bookDifference: "Every chapter ends with words you can say out loud.",
  competingBooks: "The First 90 Days; Radical Candor",
  readerMotivations: ["Wants to be respected", "Wants the team to succeed"],
  readerFears: ["Looking incompetent"],
} as unknown as BookPlan;

describe("buildCoverBrief", () => {
  it("uses the author's own words and invents nothing", () => {
    const brief = buildCoverBrief(titled, fullPlan, null);
    const text = coverBriefToText(brief);

    expect(text).toContain("Scripts, not theory.");
    expect(text).toContain("Newly promoted team leads");
    // Nothing about a genre convention, a market, or a competitor the
    // author did not name.
    expect(text).not.toMatch(/readers in this genre|typically|studies show|bestselling/i);
  });

  it("falls back to the working title when no title is chosen", () => {
    const brief = buildCoverBrief(project, fullPlan, null);
    expect(brief.bookTitle).toBe("Working Title");
    const section = brief.sections.find((s) => s.heading === "The book");
    expect(section?.missing?.message).toMatch(/not chosen a final title/i);
  });

  it("reports an empty section rather than filling it", () => {
    const brief = buildCoverBrief(titled, emptyPlan, null);
    const empty = brief.sections.filter((section) => section.lines.length === 0);

    expect(empty.length).toBeGreaterThan(0);
    for (const section of empty) {
      expect(section.missing).toBeDefined();
      expect(section.missing?.href).toContain(project.id);
    }
  });

  it("scores completeness from sections that actually have content", () => {
    expect(buildCoverBrief(titled, emptyPlan, null).completeness).toBeLessThan(0.5);
    expect(buildCoverBrief(titled, fullPlan, null).completeness).toBe(1);
  });

  it("handles plan fields that are arrays as well as text", () => {
    const brief = buildCoverBrief(titled, fullPlan, null);
    const tone = brief.sections.find((s) => s.heading === "Tone the cover should carry");
    expect(tone?.lines).toContain("Wants to be respected");
    expect(tone?.lines).toContain("Looking incompetent");
  });

  it("drops blank entries out of an array field", () => {
    const plan = {
      ...fullPlan,
      readerMotivations: ["  ", "Wants a promotion", ""],
      readerFears: [],
    } as unknown as BookPlan;
    const tone = buildCoverBrief(titled, plan, null).sections.find(
      (s) => s.heading === "Tone the cover should carry",
    );
    expect(tone?.lines).toEqual(["Wants a promotion"]);
  });

  it("includes the accepted positioning when there is one", () => {
    const brief = buildCoverBrief(titled, emptyPlan, {
      refinedAngle: "Scripts over theory.",
      suggestedPromise: "Run your first team without guessing.",
    } as never);

    const angle = brief.sections.find((s) => s.heading === "What makes it different");
    expect(angle?.lines).toContain("Scripts over theory.");
  });

  it("gives the ebook and print specs, which differ where they must", () => {
    const brief = buildCoverBrief(titled, fullPlan, null);
    const ebook = brief.ebookSpecs.map((spec) => spec.value).join(" ");
    const print = brief.printSpecs.map((spec) => spec.value).join(" ");

    expect(ebook).toContain("RGB");
    // Print is CMYK, and the difference is stated rather than left for the
    // author to discover at the printer.
    expect(print).toMatch(/CMYK/);
    expect(print).toMatch(/bleed|0\.125/i);
  });

  it("never claims a retailer will accept the cover", () => {
    const brief = buildCoverBrief(titled, fullPlan, null);
    const notes = [...brief.ebookSpecs, ...brief.printSpecs]
      .map((spec) => `${spec.value} ${spec.note ?? ""}`)
      .join(" ");
    expect(notes).not.toMatch(/guaranteed|will be accepted|approved by/i);
  });
});

describe("cover honesty rules", () => {
  it("name the claims that must not appear on a cover", () => {
    const joined = COVER_HONESTY_RULES.join(" ").toLowerCase();
    expect(joined).toContain("bestseller");
    expect(joined).toContain("endorsement");
    expect(joined).toContain("credential");
    expect(joined).toMatch(/rights/);
  });

  it("do not tell the author their book is good", () => {
    const joined = [...COVER_PRINCIPLES, ...COVER_HONESTY_RULES].join(" ");
    expect(joined).not.toMatch(/your book is (great|excellent|amazing)/i);
  });
});

describe("coverBriefToText", () => {
  it("marks unwritten sections rather than omitting them", () => {
    const text = coverBriefToText(buildCoverBrief(titled, emptyPlan, null));
    expect(text).toContain("(not written yet)");
    // The heading is still there, so a designer sees what is missing.
    expect(text).toContain("WHO IT IS FOR");
  });

  it("carries the specifications and the honesty rules", () => {
    const text = coverBriefToText(buildCoverBrief(titled, fullPlan, null));
    expect(text).toContain("EBOOK COVER SPECIFICATIONS");
    expect(text).toContain("PRINT COVER SPECIFICATIONS");
    expect(text).toContain("DO NOT PUT ON THE COVER");
  });
});
