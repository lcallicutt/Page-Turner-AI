import { describe, expect, it } from "vitest";

import {
  runDeterministicChecks,
  type DeterministicCheckInput,
} from "@/lib/manuscript/deterministic-checks";
import { buildTableOfContents } from "@/lib/manuscript/table-of-contents";
import { parseBlocks } from "@/lib/manuscript/parse-blocks";
import type { AssembledDocument, DocumentSection } from "@/lib/manuscript/document-types";
import type { ManuscriptStyleSheet } from "@/db/schema";

function chapter(
  number: number,
  title: string,
  html: string,
  overrides: Partial<DocumentSection> = {},
): DocumentSection {
  const id = `chapter-${number}`;
  const blocks = parseBlocks(html, id);
  return {
    id,
    role: "chapter",
    itemType: "chapter",
    title,
    number,
    blocks,
    wordCount: html
      .replace(/<[^>]*>/g, " ")
      .split(/\s+/)
      .filter(Boolean).length,
    includeInToc: true,
    sourceId: `src-${number}`,
    sourceVersion: 1,
    ...overrides,
  };
}

function makeInput(
  sections: DocumentSection[],
  overrides: Partial<DeterministicCheckInput> = {},
): DeterministicCheckInput {
  const document: AssembledDocument = {
    schemaVersion: 1,
    metadata: {
      title: "Book",
      subtitle: null,
      author: null,
      generatedAt: "2026-07-30T00:00:00.000Z",
      checksum: "abc",
    },
    sections,
    toc: buildTableOfContents(sections),
    wordCount: sections.reduce((n, s) => n + s.wordCount, 0),
  };
  return {
    document,
    assemblyIssues: [],
    styleSheet: null,
    chapterTargets: new Map(),
    chapterRequirements: new Map(),
    ...overrides,
  };
}

const typeOf = (findings: { findingType: string }[]) => findings.map((f) => f.findingType);

describe("placeholder detection", () => {
  it("finds the AI's own [AUTHOR: ...] markers", () => {
    const findings = runDeterministicChecks(
      makeInput([
        chapter(1, "One", "<p>Here is where [AUTHOR: add your client story] belongs.</p>"),
      ]),
    );
    const placeholders = findings.filter((f) => f.findingType === "unresolved-placeholder");
    expect(placeholders).toHaveLength(1);
    expect(placeholders[0].originalText).toBe("[AUTHOR: add your client story]");
    // A placeholder that reaches print is a real problem, not a style note.
    expect(placeholders[0].severity).toBe("blocking");
  });

  it("finds bracketed reminders and bare to-do markers", () => {
    const findings = runDeterministicChecks(
      makeInput([
        chapter(
          1,
          "One",
          "<p>[Add example] here.</p><p>TODO finish this.</p><p>[Source needed]</p>",
        ),
      ]),
    );
    expect(findings.filter((f) => f.findingType === "unresolved-placeholder").length).toBe(3);
  });

  it("finds every occurrence, not just the first", () => {
    // The scan must drain: an author with three gaps needs to see three,
    // and a loop that stops at the first would look identical on a
    // one-placeholder chapter.
    const findings = runDeterministicChecks(
      makeInput([
        chapter(1, "One", "<p>[AUTHOR: one]</p><p>[AUTHOR: two]</p><p>[AUTHOR: three]</p>"),
      ]),
    );
    expect(findings.filter((f) => f.findingType === "unresolved-placeholder")).toHaveLength(3);
  });

  it("scans every chapter, not just the first", () => {
    const findings = runDeterministicChecks(
      makeInput([
        chapter(1, "One", "<p>[AUTHOR: first]</p>"),
        chapter(2, "Two", "<p>[AUTHOR: second]</p>"),
      ]),
    );
    expect(findings.filter((f) => f.findingType === "unresolved-placeholder")).toHaveLength(2);
  });

  it("does not treat every bracketed phrase as a placeholder", () => {
    // Nonfiction is full of legitimate brackets. Flagging them all buries
    // the real placeholders, which is how authors learn to ignore findings.
    const findings = runDeterministicChecks(
      makeInput([
        chapter(
          1,
          "One",
          "<p>She wrote &quot;their [sic] argument&quot; and cited [Smith 2019] directly.</p>",
        ),
      ]),
    );
    expect(typeOf(findings)).not.toContain("unresolved-placeholder");
  });

  it("does not flag TODO inside an ordinary word", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>TODOs are a productivity trap for many people.</p>")]),
    );
    expect(typeOf(findings)).not.toContain("unresolved-placeholder");
  });
});

describe("duplicate detection", () => {
  it("reports two chapters sharing a number as high severity", () => {
    const findings = runDeterministicChecks(
      makeInput([
        chapter(1, "One", "<p>Body text here.</p>"),
        chapter(1, "Different", "<p>Other body text.</p>", {
          id: "chapter-1b",
          sourceId: "src-1b",
        }),
      ]),
    );
    const dup = findings.find((f) => f.title === "Two chapters share a number");
    expect(dup?.severity).toBe("high");
  });

  it("reports two chapters sharing a title as the author's call", () => {
    const findings = runDeterministicChecks(
      makeInput([
        chapter(1, "Introduction", "<p>Body text here.</p>"),
        chapter(2, "introduction", "<p>Other body text.</p>"),
      ]),
    );
    const dup = findings.find((f) => f.findingType === "duplicate-heading");
    expect(dup).toBeDefined();
    expect(dup!.requiresAuthorJudgment).toBe(true);
  });

  it("reports a heading repeated inside one chapter", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<h2>Setup</h2><p>a</p><h2>Setup</h2><p>b</p>")]),
    );
    expect(findings.some((f) => f.title === "Repeated heading within a chapter")).toBe(true);
  });

  it("says nothing when titles and numbers are distinct", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>a b c</p>"), chapter(2, "Two", "<p>d e f</p>")]),
    );
    expect(findings.filter((f) => f.findingType === "duplicate-heading")).toHaveLength(0);
  });
});

describe("repeated paragraphs", () => {
  const long =
    "This is a substantial paragraph that says something worth repeating by accident.";

  it("catches an adjacent duplicate paragraph", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", `<p>${long}</p><p>${long}</p>`)]),
    );
    const dup = findings.find((f) => f.title === "Paragraph repeated back to back");
    expect(dup).toBeDefined();
    // A copy-paste slip is a fact, not a judgement call.
    expect(dup!.requiresAuthorJudgment).toBe(false);
  });

  it("ignores a short repeated line, which is usually deliberate", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>Try it.</p><p>Try it.</p>")]),
    );
    expect(findings.some((f) => f.title === "Paragraph repeated back to back")).toBe(false);
  });

  it("ignores duplicates that are not adjacent", () => {
    const findings = runDeterministicChecks(
      makeInput([
        chapter(1, "One", `<p>${long}</p><p>Something else entirely.</p><p>${long}</p>`),
      ]),
    );
    expect(findings.some((f) => f.title === "Paragraph repeated back to back")).toBe(false);
  });
});

describe("chapter length", () => {
  const body = `<p>${"word ".repeat(100)}</p>`;

  it("warns when a chapter is far under target", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", body)], {
        chapterTargets: new Map([["src-1", 1000]]),
      }),
    );
    const warn = findings.find((f) => f.findingType === "chapter-length-warning");
    expect(warn?.title).toBe("Chapter is much shorter than planned");
  });

  it("warns when a chapter is far over target", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", body)], {
        chapterTargets: new Map([["src-1", 30]]),
      }),
    );
    expect(findings.some((f) => f.title === "Chapter is much longer than planned")).toBe(true);
  });

  it("says nothing when the chapter is near its target", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", body)], {
        chapterTargets: new Map([["src-1", 100]]),
      }),
    );
    expect(typeOf(findings)).not.toContain("chapter-length-warning");
  });

  it("says nothing when no target was set", () => {
    const findings = runDeterministicChecks(makeInput([chapter(1, "One", body)]));
    expect(typeOf(findings)).not.toContain("chapter-length-warning");
  });
});

describe("long paragraphs", () => {
  it("flags a wall of text", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", `<p>${"word ".repeat(300)}</p>`)]),
    );
    expect(findings.some((f) => f.title === "Very long paragraph")).toBe(true);
  });

  it("leaves an ordinary paragraph alone", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", `<p>${"word ".repeat(80)}</p>`)]),
    );
    expect(findings.some((f) => f.title === "Very long paragraph")).toBe(false);
  });
});

describe("brief requirements", () => {
  it("notes a missing conclusion when the brief asked for one", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>Some content that just stops.</p>")], {
        chapterRequirements: new Map([
          ["src-1", { needsConclusion: true, needsCallToAction: false }],
        ]),
      }),
    );
    const finding = findings.find((f) => f.findingType === "weak-conclusion");
    expect(finding).toBeDefined();
    // This check reads signposting words, so it can be wrong — it says so,
    // and it defers to the author.
    expect(finding!.requiresAuthorJudgment).toBe(true);
    expect(finding!.description).toContain("can be wrong");
  });

  it("stays quiet when the chapter does close", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>Body.</p><p>In short, this is what it means.</p>")], {
        chapterRequirements: new Map([
          ["src-1", { needsConclusion: true, needsCallToAction: false }],
        ]),
      }),
    );
    expect(typeOf(findings)).not.toContain("weak-conclusion");
  });

  it("notes a missing call to action when the brief asked for one", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>Some content that just stops.</p>")], {
        chapterRequirements: new Map([
          ["src-1", { needsConclusion: false, needsCallToAction: true }],
        ]),
      }),
    );
    expect(findings.some((f) => f.title === "No obvious call to action")).toBe(true);
  });

  it("checks nothing when the brief asked for nothing", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>Some content that just stops.</p>")]),
    );
    expect(typeOf(findings)).not.toContain("weak-conclusion");
  });
});

describe("repeated phrases across the book", () => {
  it("reports a repeated phrase as information, deferring to the author", () => {
    const phrase = "run a weekly one on one meeting";
    const findings = runDeterministicChecks(
      makeInput([
        chapter(1, "One", `<p>${phrase} with each person.</p><p>${phrase} again here.</p>`),
        chapter(2, "Two", `<p>${phrase} every week.</p><p>${phrase} without fail.</p>`),
      ]),
    );
    const repeat = findings.find(
      (f) => f.findingType === "repeated-phrase" && f.severity === "info",
    );
    expect(repeat).toBeDefined();
    // Nonfiction reinforces its core ideas on purpose. This is never a
    // problem the tool decides on the author's behalf.
    expect(repeat!.requiresAuthorJudgment).toBe(true);
    expect(repeat!.description).toContain("often deliberate");
  });

  it("stays quiet for ordinary prose", () => {
    const findings = runDeterministicChecks(
      makeInput([
        chapter(
          1,
          "One",
          "<p>Every chapter says something completely different from the last.</p>",
        ),
        chapter(2, "Two", "<p>Nothing here repeats what came before it in any way at all.</p>"),
      ]),
    );
    expect(
      findings.filter((f) => f.severity === "info" && f.findingType === "repeated-phrase"),
    ).toHaveLength(0);
  });

  it("caps how many it reports, so useful findings are not buried", () => {
    const sections = Array.from({ length: 6 }, (_, i) =>
      chapter(i + 1, `Ch ${i + 1}`, `<p>${"the same six word phrase repeated ".repeat(8)}</p>`),
    );
    const findings = runDeterministicChecks(makeInput(sections));
    expect(
      findings.filter((f) => f.findingType === "repeated-phrase").length,
    ).toBeLessThanOrEqual(15);
  });
});

describe("style sheet consistency", () => {
  const styleSheet = {
    preferredTerms: [
      { preferred: "ebook", instead_of: ["e-book", "E-Book"], note: "One word." },
    ],
    prohibitedTerms: ["game-changer"],
    capitalizationRules: [{ term: "pageturner", correct: "PageTurner" }],
    hyphenationRules: null,
    acronymRules: null,
  } as unknown as ManuscriptStyleSheet;

  it("suggests the preferred term with a concrete replacement", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>Writing an e-book is hard work.</p>")], { styleSheet }),
    );
    const finding = findings.find((f) => f.findingType === "inconsistent-term");
    expect(finding?.originalText).toBe("e-book");
    expect(finding?.suggestedText).toBe("ebook");
  });

  it("flags a term on the avoid list", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>This is a real game-changer for you.</p>")], {
        styleSheet,
      }),
    );
    expect(findings.some((f) => f.title.includes("avoid list"))).toBe(true);
  });

  it("flags wrong capitalization and offers the right form", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>We built pageturner for authors.</p>")], { styleSheet }),
    );
    const finding = findings.find((f) => f.findingType === "inconsistent-capitalization");
    expect(finding?.suggestedText).toBe("PageTurner");
  });

  it("accepts the correct capitalization silently", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>We built PageTurner for authors.</p>")], { styleSheet }),
    );
    expect(typeOf(findings)).not.toContain("inconsistent-capitalization");
  });

  it("matches whole words only", () => {
    // "rebook" contains "ebook" but is a different word.
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>Please rebook the appointment.</p>")], {
        styleSheet: {
          ...styleSheet,
          preferredTerms: [{ preferred: "reschedule", instead_of: ["book"] }],
        } as unknown as ManuscriptStyleSheet,
      }),
    );
    expect(typeOf(findings)).not.toContain("inconsistent-term");
  });

  it("runs no style checks when there is no style sheet", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>Writing an e-book is hard work.</p>")]),
    );
    expect(typeOf(findings)).not.toContain("inconsistent-term");
  });
});

describe("assembly issues become findings", () => {
  it("carries a blocking assembly issue through at blocking severity", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>text</p>")], {
        assemblyIssues: [
          {
            type: "empty-chapter",
            severity: "blocking",
            message: "Chapter 2 has no content.",
            sectionId: "chapter-2",
            sourceId: "src-2",
          },
        ],
      }),
    );
    const finding = findings.find((f) => f.title === "Chapter has no content");
    expect(finding?.severity).toBe("blocking");
    expect(finding?.sourceId).toBe("src-2");
  });

  it("downgrades a warning-level issue to medium", () => {
    const findings = runDeterministicChecks(
      makeInput([chapter(1, "One", "<p>text</p>")], {
        assemblyIssues: [
          {
            type: "empty-matter-item",
            severity: "warning",
            message: "Dedication is empty.",
            sectionId: "front-matter-dedication-0",
            sourceId: "fm-1",
          },
        ],
      }),
    );
    expect(findings.find((f) => f.title === "Enabled page is empty")?.severity).toBe("medium");
  });
});

describe("a clean manuscript", () => {
  it("produces no blocking findings", () => {
    const findings = runDeterministicChecks(
      makeInput([
        chapter(
          1,
          "Getting Started",
          "<p>A clean opening chapter with real content in it.</p>",
        ),
        chapter(2, "Going Deeper", "<p>A second chapter that says something different.</p>"),
      ]),
    );
    expect(findings.filter((f) => f.severity === "blocking")).toHaveLength(0);
  });
});
