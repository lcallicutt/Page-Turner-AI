/**
 * Rich text handling for chapter bodies.
 *
 * Chapter content is stored as a *very* small HTML subset. Two rules make
 * that safe:
 *
 * 1. **Allow-list, never deny-list.** `sanitizeRichText` rebuilds the
 *    document from the tags it recognizes and drops everything else. A tag
 *    or attribute nobody thought about is discarded by default rather than
 *    surviving because no rule matched it — so no `<script>`, no event
 *    handlers, no `javascript:` URLs, no inline styles.
 * 2. **The server is the only writer.** Every path that stores content
 *    sanitizes first, including AI output. Prose that came back from a
 *    model is untrusted exactly like prose typed into a browser.
 *
 * This module is intentionally dependency-free and runs identically on the
 * server and in tests. It is *not* a general-purpose HTML sanitizer — it
 * only has to be correct for the small grammar the editor produces.
 */

/** Block-level tags the editor may produce. */
const ALLOWED_BLOCK_TAGS = new Set(["p", "h2", "h3", "blockquote", "ul", "ol", "li"]);

/** Inline tags the editor may produce. */
const ALLOWED_INLINE_TAGS = new Set(["strong", "em", "br"]);

const ALLOWED_TAGS = new Set([...ALLOWED_BLOCK_TAGS, ...ALLOWED_INLINE_TAGS]);

/** Tags whose entire contents are dropped, not just the tag itself. */
const VOID_CONTENT_TAGS = new Set(["script", "style", "iframe", "object", "embed", "template"]);

/** Tags that never have a closing partner. */
const SELF_CLOSING_TAGS = new Set(["br"]);

/** Hard cap on stored chapter content, in characters. */
export const MAX_CHAPTER_CONTENT_LENGTH = 200_000;

/** Hard cap on a single section's content, in characters. */
export const MAX_SECTION_CONTENT_LENGTH = 60_000;

/** Hard cap on a selection handed to an AI editing action. */
export const MAX_SELECTION_LENGTH = 6_000;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const codePoint =
        body.startsWith("#x") || body.startsWith("#X")
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return "";
      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return "";
      }
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named ?? match;
  });
}

function escapeText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Strip control characters that carry no meaning in prose. Newlines and
 * tabs survive; everything else in the C0 range does not.
 */
function stripControlCharacters(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

interface Token {
  kind: "text" | "open" | "close";
  value: string;
}

/**
 * Tokenize into text runs and *bare* tags. Attributes are read but never
 * kept: the allowed grammar has no attributes at all, so discarding them
 * wholesale removes an entire class of injection without needing to reason
 * about which ones are safe.
 */
function tokenize(html: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(html)) !== null) {
    if (match.index > cursor) {
      tokens.push({ kind: "text", value: html.slice(cursor, match.index) });
    }
    const name = match[1].toLowerCase();
    tokens.push({ kind: match[0].startsWith("</") ? "close" : "open", value: name });
    cursor = match.index + match[0].length;
  }
  if (cursor < html.length) {
    tokens.push({ kind: "text", value: html.slice(cursor) });
  }
  return tokens;
}

/**
 * Sanitize chapter or section rich text into the stored subset.
 *
 * Unknown tags are dropped but their text is kept — a paste from a word
 * processor arrives wrapped in `<span>` and `<div>`, and the author's
 * words matter more than the markup around them. `<script>` and friends
 * are the exception: their *contents* go too.
 *
 * Loose text is wrapped in a paragraph so the stored document is always a
 * sequence of blocks, which is what the editor and the exporters expect.
 */
export function sanitizeRichText(
  input: string | null | undefined,
  maxLength: number = MAX_CHAPTER_CONTENT_LENGTH,
): string {
  if (input === null || input === undefined) return "";

  const source = stripControlCharacters(String(input));
  const tokens = tokenize(source);

  const out: string[] = [];
  /** Open allowed tags, innermost last, so closes can be matched. */
  const openStack: string[] = [];
  /** Depth inside a tag whose contents must be discarded entirely. */
  let suppressDepth = 0;
  let suppressTag: string | null = null;

  const inBlock = () => openStack.some((tag) => ALLOWED_BLOCK_TAGS.has(tag));

  for (const token of tokens) {
    if (suppressDepth > 0) {
      if (token.kind === "close" && token.value === suppressTag) {
        suppressDepth -= 1;
        if (suppressDepth === 0) suppressTag = null;
      } else if (token.kind === "open" && token.value === suppressTag) {
        suppressDepth += 1;
      }
      continue;
    }

    if (token.kind === "text") {
      const text = escapeText(decodeEntities(token.value));
      if (!text.trim()) {
        // Whitespace between blocks is layout, not content; keep it only
        // where it sits inside a block and can matter between words.
        if (inBlock() && text.length > 0) out.push(" ");
        continue;
      }
      if (!inBlock()) out.push("<p>");
      out.push(text);
      if (!inBlock()) out.push("</p>");
      continue;
    }

    if (token.kind === "open") {
      if (VOID_CONTENT_TAGS.has(token.value)) {
        suppressDepth = 1;
        suppressTag = token.value;
        continue;
      }
      if (!ALLOWED_TAGS.has(token.value)) continue;

      if (SELF_CLOSING_TAGS.has(token.value)) {
        // A line break outside any block would produce a stray element;
        // it only means something within a paragraph.
        if (inBlock()) out.push("<br>");
        continue;
      }
      // `li` only exists inside a list, and a stray one would produce
      // invalid markup that renders unpredictably.
      if (token.value === "li" && !openStack.some((tag) => tag === "ul" || tag === "ol")) {
        continue;
      }
      out.push(`<${token.value}>`);
      openStack.push(token.value);
      continue;
    }

    // Close: only honour it if it matches something actually open, and
    // close anything nested inside it first so the output stays balanced
    // even when the input was not.
    const index = openStack.lastIndexOf(token.value);
    if (index === -1) continue;
    while (openStack.length > index) {
      out.push(`</${openStack.pop()}>`);
    }
  }

  // Anything the input left open, we close.
  while (openStack.length > 0) {
    out.push(`</${openStack.pop()}>`);
  }

  let html = out.join("");
  // Collapse the empty blocks that unwrapping unknown tags tends to leave.
  html = html.replace(/<(p|h2|h3|blockquote|li)>\s*<\/\1>/g, "");
  html = html.replace(/<(ul|ol)>\s*<\/\1>/g, "");
  html = html.trim();

  if (html.length > maxLength) {
    // Truncating markup would leave torn tags, so fall back to the plain
    // text and re-wrap it. Losing formatting beats storing broken HTML.
    const plain = richTextToPlainText(html).slice(0, maxLength - 10);
    return `<p>${escapeText(plain)}</p>`;
  }
  return html;
}

/**
 * Flatten rich text to plain text. Block boundaries become newlines so
 * word counting and prompt assembly see the same word boundaries a reader
 * would.
 */
export function richTextToPlainText(html: string | null | undefined): string {
  if (!html) return "";
  let text = String(html);
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/(p|h2|h3|blockquote|li|ul|ol)>/gi, "\n");
  text = text.replace(/<[^>]*>/g, "");
  text = decodeEntities(text);
  text = stripControlCharacters(text);
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Count words in rich text, deterministically and on the server.
 *
 * "Deterministic" is the requirement that matters: the dashboard, the
 * progress bar, and the chapter list must all agree, and they only can if
 * one function owns the definition. Browsers never contribute a count —
 * they may display one, but what gets stored is always recomputed here.
 *
 * A word is a run of characters separated by whitespace, after markup is
 * removed. Hyphenated and apostrophised words count once, which matches
 * what authors expect from a word processor.
 */
export function countWords(html: string | null | undefined): number {
  const plain = richTextToPlainText(html);
  if (!plain) return 0;
  const matches = plain.match(/[^\s]+/g);
  if (!matches) return 0;
  // A run of pure punctuation ("—", "…") is not a word.
  return matches.filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

/** Convert plain text (e.g. a model's prose) into the stored subset. */
export function plainTextToRichText(text: string | null | undefined): string {
  if (!text) return "";
  const paragraphs = stripControlCharacters(String(text))
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return "";
  return paragraphs
    .map((block) => `<p>${escapeText(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Rough reading time in minutes, at a conventional 240 words per minute. */
export function readingTimeMinutes(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / 240));
}
