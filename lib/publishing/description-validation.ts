/**
 * Deterministic description checks — guidance for the author, computed
 * server-side and shown before approval. Passing them is not retailer
 * acceptance, and the UI says so.
 */
export function validateDescription(plain: string): string[] {
  const problems: string[] = [];
  const trimmed = plain.trim();
  if (!trimmed) return ["The description is empty."];

  if (/\[[A-Z][A-Z0-9 _-]{1,40}\]/.test(trimmed)) {
    problems.push("An unresolved [PLACEHOLDER] is still in the text.");
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  const capsWords = words.filter(
    (word) => word.length > 3 && word === word.toUpperCase() && /[A-Z]/.test(word),
  );
  if (capsWords.length > Math.max(3, words.length * 0.1)) {
    problems.push("Heavy use of ALL CAPS — retailers often flag this.");
  }
  if (/<(script|style|iframe|img|table|div)\b/i.test(trimmed)) {
    problems.push("HTML tags in the text — paste plain text into the retailer form.");
  }
  if (
    /(five|5)[- ]star|★{3,}|verified review|"[^"]{10,}"\s*[-–—]\s*(amazon|goodreads)/i.test(
      trimmed,
    )
  ) {
    problems.push(
      "Text that reads like a quoted review — retailers prohibit reviews in descriptions.",
    );
  }
  if (/best[- ]?sell(er|ing)|#1\s|number one book/i.test(trimmed)) {
    problems.push(
      "A bestseller claim — only make it if it is verifiably true, and check retailer policy.",
    );
  }
  if (
    /guarantee[ds]?\s+(results|success|income|earnings)|money[- ]back guarantee/i.test(trimmed)
  ) {
    problems.push(
      "A guarantee of results — unsupported guarantees are risky and often prohibited.",
    );
  }
  if (trimmed.length > 4000) {
    problems.push("Very long — check the retailer's current length limit before pasting.");
  }
  if (words.length < 40) {
    problems.push(
      "Very short — most descriptions state the problem, the promise, and a next step.",
    );
  }
  return problems;
}
