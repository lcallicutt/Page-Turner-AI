import { readingTimeMinutes } from "./rich-text";

export { formatWordCount } from "./stats";

/** Reading time as a phrase, for display beside a chapter. */
export function readingTime(wordCount: number): string {
  if (wordCount === 0) return "no time at all";
  const minutes = readingTimeMinutes(wordCount);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0
    ? `${hours} hour${hours === 1 ? "" : "s"}`
    : `${hours}h ${rest}m`;
}

/**
 * Placeholders the AI left in place of the author's own material.
 *
 * The convention is `[AUTHOR: ...]`, written by the prompt layer whenever a
 * chapter needs a story, a result, or a number only the author can supply.
 * Finding them is how the review page can warn before a chapter is
 * approved with a gap still in it.
 */
export function findAuthorPlaceholders(text: string): string[] {
  return Array.from(text.matchAll(/\[AUTHOR:[^\]]*\]/g)).map((match) => match[0]);
}
