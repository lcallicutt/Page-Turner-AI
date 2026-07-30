import { describe, expect, it } from "vitest";

import {
  MAX_CHAPTER_CONTENT_LENGTH,
  countWords,
  plainTextToRichText,
  readingTimeMinutes,
  richTextToPlainText,
  sanitizeRichText,
} from "@/lib/manuscript/rich-text";

/**
 * The sanitizer is the boundary between "text a browser or a model sent
 * us" and "text we store and later render". These tests are the record of
 * what that boundary guarantees.
 */
describe("sanitizeRichText — hostile input", () => {
  it("drops script tags and their contents entirely", () => {
    const output = sanitizeRichText("<p>Before</p><script>alert(1)</script><p>After</p>");
    expect(output).not.toContain("script");
    expect(output).not.toContain("alert");
    expect(output).toContain("Before");
    expect(output).toContain("After");
  });

  it("drops style, iframe, object, embed and template contents", () => {
    for (const tag of ["style", "iframe", "object", "embed", "template"]) {
      const output = sanitizeRichText(`<p>Keep</p><${tag}>DANGER</${tag}>`);
      expect(output).not.toContain("DANGER");
      expect(output).toContain("Keep");
    }
  });

  it("strips every attribute, including event handlers", () => {
    const output = sanitizeRichText('<p onclick="steal()" class="x" style="color:red">Hi</p>');
    expect(output).toBe("<p>Hi</p>");
  });

  it("cannot be tricked into emitting an anchor with a javascript: URL", () => {
    const output = sanitizeRichText('<a href="javascript:alert(1)">Click</a>');
    // The anchor is not in the allow-list, so only its text survives.
    expect(output).not.toContain("<a");
    expect(output).not.toContain("javascript:");
    expect(output).toContain("Click");
  });

  it("neutralizes an img with an onerror handler", () => {
    const output = sanitizeRichText('<img src=x onerror="alert(1)">');
    expect(output).not.toContain("img");
    expect(output).not.toContain("onerror");
  });

  it("escapes stray angle brackets in text so they cannot form a tag", () => {
    const output = sanitizeRichText("<p>5 &lt; 10 and a < b</p>");
    expect(output).not.toMatch(/<[^/pbhulieqorstm]/);
    expect(richTextToPlainText(output)).toContain("5 < 10");
  });

  it("does not resurrect a tag from an encoded entity", () => {
    const output = sanitizeRichText("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
    // Decoded once, then re-escaped as text — never as markup.
    expect(output).toContain("&lt;script&gt;");
    expect(output).not.toContain("<script>");
  });

  it("keeps the words when unknown wrapper tags are dropped", () => {
    const pasted = '<div class="doc"><span style="font: x">Pasted from Word</span></div>';
    expect(richTextToPlainText(sanitizeRichText(pasted))).toBe("Pasted from Word");
  });

  it("strips control characters", () => {
    const output = sanitizeRichText("<p>a\u0000b\u0007c</p>");
    expect(output).toBe("<p>abc</p>");
  });
});

describe("sanitizeRichText — well-formedness", () => {
  it("preserves the allowed block and inline grammar", () => {
    const input = "<h2>Title</h2><p>Body with <strong>bold</strong> and <em>italic</em>.</p>";
    expect(sanitizeRichText(input)).toBe(input);
  });

  it("balances tags the input left open", () => {
    const output = sanitizeRichText("<p>One<p>Two");
    // Every open tag is closed exactly once.
    expect((output.match(/<p>/g) ?? []).length).toBe((output.match(/<\/p>/g) ?? []).length);
  });

  it("ignores a closing tag that was never opened", () => {
    expect(sanitizeRichText("</p><p>Real</p>")).toBe("<p>Real</p>");
  });

  it("closes nested tags in the right order when a close is out of sequence", () => {
    const output = sanitizeRichText("<p><strong>Bold</p>");
    expect(output).toBe("<p><strong>Bold</strong></p>");
  });

  it("wraps loose text in a paragraph", () => {
    expect(sanitizeRichText("Just words")).toBe("<p>Just words</p>");
  });

  it("drops a list item that is not inside a list", () => {
    const output = sanitizeRichText("<li>Orphan</li>");
    expect(output).not.toContain("<li>");
    expect(output).toContain("Orphan");
  });

  it("keeps list items inside a list", () => {
    expect(sanitizeRichText("<ul><li>One</li><li>Two</li></ul>")).toBe(
      "<ul><li>One</li><li>Two</li></ul>",
    );
  });

  it("removes empty blocks left behind by unwrapping", () => {
    expect(sanitizeRichText("<p></p><p>Real</p><p>  </p>")).toBe("<p>Real</p>");
  });

  it("falls back to plain text rather than storing truncated markup", () => {
    const huge = `<p>${"word ".repeat(60_000)}</p>`;
    const output = sanitizeRichText(huge);
    expect(output.length).toBeLessThanOrEqual(MAX_CHAPTER_CONTENT_LENGTH);
    // Whatever came back is still balanced, never a torn tag.
    expect((output.match(/<p>/g) ?? []).length).toBe((output.match(/<\/p>/g) ?? []).length);
  });

  it("is idempotent — sanitizing twice changes nothing", () => {
    const messy = '<div><p onclick="x">Hello <b>there</b></p><script>bad()</script></div>';
    const once = sanitizeRichText(messy);
    expect(sanitizeRichText(once)).toBe(once);
  });

  it("returns an empty string for null and undefined", () => {
    expect(sanitizeRichText(null)).toBe("");
    expect(sanitizeRichText(undefined)).toBe("");
  });
});

describe("countWords", () => {
  it("counts words in rich text, ignoring markup", () => {
    expect(countWords("<p>One two three</p>")).toBe(3);
    expect(countWords("<h2>Title</h2><p>Body text here</p>")).toBe(4);
  });

  it("does not merge words across block boundaries", () => {
    // Without newline insertion this would read "onetwo" and count 1.
    expect(countWords("<p>one</p><p>two</p>")).toBe(2);
  });

  it("treats a line break as a word boundary", () => {
    expect(countWords("<p>one<br>two</p>")).toBe(2);
  });

  it("counts a hyphenated or apostrophised word once", () => {
    expect(countWords("<p>self-aware</p>")).toBe(1);
    expect(countWords("<p>don't</p>")).toBe(1);
  });

  it("does not count stray punctuation as a word", () => {
    expect(countWords("<p>Yes — really …</p>")).toBe(2);
  });

  it("is zero for empty, blank, and markup-only input", () => {
    expect(countWords("")).toBe(0);
    expect(countWords(null)).toBe(0);
    expect(countWords("<p></p>")).toBe(0);
    expect(countWords("<p>   </p>")).toBe(0);
  });

  it("decodes entities before counting, so they cannot inflate the total", () => {
    // "&amp;" is one punctuation token, not a word, and certainly not the
    // four tokens a naive count of the raw markup would find.
    expect(countWords("<p>Tom &amp; Jerry</p>")).toBe(2);
    // A non-breaking space separates words just like a real one.
    expect(countWords("<p>a&nbsp;b</p>")).toBe(2);
  });

  it("gives the same answer for the same prose regardless of markup", () => {
    const a = countWords("<p>The quick brown fox</p>");
    const b = countWords("<h2>The quick</h2><p>brown fox</p>");
    const c = countWords("<ul><li>The</li><li>quick brown fox</li></ul>");
    expect(a).toBe(4);
    expect(b).toBe(4);
    expect(c).toBe(4);
  });
});

describe("plainTextToRichText", () => {
  it("turns blank-line-separated prose into paragraphs", () => {
    expect(plainTextToRichText("One.\n\nTwo.")).toBe("<p>One.</p><p>Two.</p>");
  });

  it("turns a single newline into a line break", () => {
    expect(plainTextToRichText("One\nTwo")).toBe("<p>One<br>Two</p>");
  });

  it("escapes markup that arrived as plain text", () => {
    const output = plainTextToRichText("<script>alert(1)</script>");
    expect(output).not.toContain("<script>");
    expect(output).toContain("&lt;script&gt;");
  });

  it("survives a round trip through the sanitizer unchanged", () => {
    const rich = plainTextToRichText("First para.\n\nSecond para.");
    expect(sanitizeRichText(rich)).toBe(rich);
  });
});

describe("readingTimeMinutes", () => {
  it("never reports zero minutes for real content", () => {
    expect(readingTimeMinutes(10)).toBe(1);
  });

  it("scales at roughly 240 words per minute", () => {
    expect(readingTimeMinutes(2400)).toBe(10);
  });
});
