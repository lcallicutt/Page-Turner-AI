import { sanitizeRichText } from "./rich-text";
import type { BlockNode, TextRun } from "./document-types";

/**
 * Turn stored rich text into the canonical block structure.
 *
 * The input grammar is the seven-tag subset the Phase 4 sanitizer
 * produces, so this parser only has to handle tags we ourselves emit —
 * and it re-sanitizes first, so it is safe even when handed content from
 * an older row or a hand-edited database.
 *
 * Everything downstream (preview, DOCX, PDF) reads blocks rather than
 * HTML. That is the whole point: three renderers parsing HTML three
 * different ways is how "the preview looked fine but the PDF is wrong"
 * happens.
 */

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
      const code =
        body.startsWith("#x") || body.startsWith("#X")
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return "";
      try {
        return String.fromCodePoint(code);
      } catch {
        return "";
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

type Token =
  | { kind: "text"; value: string }
  | { kind: "open"; name: string }
  | { kind: "close"; name: string };

function tokenize(html: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    if (match.index > cursor) {
      tokens.push({ kind: "text", value: html.slice(cursor, match.index) });
    }
    tokens.push({
      kind: match[0].startsWith("</") ? "close" : "open",
      name: match[1].toLowerCase(),
    });
    cursor = match.index + match[0].length;
  }
  if (cursor < html.length) tokens.push({ kind: "text", value: html.slice(cursor) });
  return tokens;
}

/** Collapse adjacent runs that share formatting, so renderers emit less. */
function mergeRuns(runs: TextRun[]): TextRun[] {
  const merged: TextRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const last = merged[merged.length - 1];
    if (
      last &&
      Boolean(last.bold) === Boolean(run.bold) &&
      Boolean(last.italic) === Boolean(run.italic) &&
      last.href === run.href
    ) {
      last.text += run.text;
    } else {
      merged.push({ ...run });
    }
  }
  return merged;
}

/**
 * Parse the stored subset into blocks.
 *
 * `idPrefix` seeds heading ids so they are unique across a whole assembled
 * document — two chapters both containing "Getting Started" must not
 * produce the same anchor, or the table of contents links them to the
 * same place.
 */
export function parseBlocks(html: string | null | undefined, idPrefix: string): BlockNode[] {
  const safe = sanitizeRichText(html);
  if (!safe) return [];

  const blocks: BlockNode[] = [];
  const tokens = tokenize(safe);

  // Inline state, applied to text until the matching close tag.
  let bold = 0;
  let italic = 0;
  let headingSeq = 0;

  type Open =
    | { type: "paragraph"; runs: TextRun[] }
    | { type: "quote"; runs: TextRun[] }
    | { type: "heading"; level: 2 | 3; runs: TextRun[] }
    | { type: "list"; ordered: boolean; items: TextRun[][] }
    | { type: "item"; runs: TextRun[] };

  const stack: Open[] = [];
  const top = () => stack[stack.length - 1];

  const pushRun = (text: string) => {
    if (!text) return;
    const run: TextRun = { text };
    if (bold > 0) run.bold = true;
    if (italic > 0) run.italic = true;
    const current = top();
    if (!current) {
      // Loose text outside any block becomes its own paragraph rather
      // than being dropped.
      blocks.push({ kind: "paragraph", runs: [run] });
      return;
    }
    if (current.type === "list") return; // text between <li>s is layout
    current.runs.push(run);
  };

  const closeTop = () => {
    const current = stack.pop();
    if (!current) return;
    switch (current.type) {
      case "paragraph": {
        const runs = mergeRuns(current.runs);
        if (runs.length > 0) blocks.push({ kind: "paragraph", runs });
        break;
      }
      case "quote": {
        const runs = mergeRuns(current.runs);
        if (runs.length > 0) blocks.push({ kind: "quote", runs });
        break;
      }
      case "heading": {
        const runs = mergeRuns(current.runs);
        if (runs.length > 0) {
          headingSeq += 1;
          blocks.push({
            kind: "heading",
            level: current.level,
            runs,
            id: `${idPrefix}-h${headingSeq}`,
          });
        }
        break;
      }
      case "list": {
        if (current.items.length > 0) {
          blocks.push({ kind: "list", ordered: current.ordered, items: current.items });
        }
        break;
      }
      case "item": {
        const runs = mergeRuns(current.runs);
        const parent = top();
        if (parent?.type === "list" && runs.length > 0) parent.items.push(runs);
        break;
      }
    }
  };

  for (const token of tokens) {
    if (token.kind === "text") {
      pushRun(decodeEntities(token.value));
      continue;
    }

    if (token.kind === "open") {
      switch (token.name) {
        case "strong":
          bold += 1;
          break;
        case "em":
          italic += 1;
          break;
        case "br":
          // A line break inside a paragraph becomes a space: the canonical
          // structure has no soft-break concept, and renderers that do
          // support one gain nothing from a distinction the DOCX and PDF
          // paths would have to invent differently.
          pushRun(" ");
          break;
        case "p":
          stack.push({ type: "paragraph", runs: [] });
          break;
        case "blockquote":
          stack.push({ type: "quote", runs: [] });
          break;
        case "h2":
          stack.push({ type: "heading", level: 2, runs: [] });
          break;
        case "h3":
          stack.push({ type: "heading", level: 3, runs: [] });
          break;
        case "ul":
          stack.push({ type: "list", ordered: false, items: [] });
          break;
        case "ol":
          stack.push({ type: "list", ordered: true, items: [] });
          break;
        case "li":
          stack.push({ type: "item", runs: [] });
          break;
      }
      continue;
    }

    switch (token.name) {
      case "strong":
        bold = Math.max(0, bold - 1);
        break;
      case "em":
        italic = Math.max(0, italic - 1);
        break;
      case "br":
        break;
      default:
        closeTop();
    }
  }

  // The sanitizer guarantees balance, but close anything left anyway so a
  // hand-edited row cannot silently lose its final paragraph.
  while (stack.length > 0) closeTop();

  return blocks;
}

/** Flatten runs to plain text. */
export function runsToText(runs: TextRun[]): string {
  return runs.map((run) => run.text).join("");
}

/** Flatten a block sequence to plain text, one block per line. */
export function blocksToPlainText(blocks: BlockNode[]): string {
  const lines: string[] = [];
  for (const block of blocks) {
    switch (block.kind) {
      case "heading":
      case "paragraph":
      case "quote":
        lines.push(runsToText(block.runs));
        break;
      case "list":
        for (const item of block.items) lines.push(runsToText(item));
        break;
      case "page-break":
        break;
    }
  }
  return lines.join("\n").trim();
}
