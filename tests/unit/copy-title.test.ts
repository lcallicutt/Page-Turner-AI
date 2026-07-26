import { describe, expect, it } from "vitest";

import { buildCopyTitle } from "@/lib/planning/copy-title";
import { LIMITS } from "@/lib/validations/project";

describe("buildCopyTitle", () => {
  it("adds a Copy suffix to an original title", () => {
    expect(buildCopyTitle("My Book")).toBe("My Book (Copy)");
  });

  it("numbers subsequent copies instead of nesting them", () => {
    expect(buildCopyTitle("My Book (Copy)")).toBe("My Book (Copy 2)");
    expect(buildCopyTitle("My Book (Copy 2)")).toBe("My Book (Copy 3)");
    expect(buildCopyTitle("My Book (Copy 9)")).toBe("My Book (Copy 10)");
  });

  it("keeps the result within the title length limit", () => {
    const long = "x".repeat(LIMITS.title);
    const result = buildCopyTitle(long, LIMITS.title);
    expect(result.length).toBeLessThanOrEqual(LIMITS.title);
    expect(result.endsWith("(Copy)")).toBe(true);
  });

  it("leaves a title containing the word Copy elsewhere alone", () => {
    expect(buildCopyTitle("How to Copy Great Writing")).toBe(
      "How to Copy Great Writing (Copy)",
    );
  });
});
