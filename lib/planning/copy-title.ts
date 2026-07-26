/**
 * Build the title for a duplicated project:
 * "My Book" → "My Book (Copy)" → "My Book (Copy 2)" → "My Book (Copy 3)"
 *
 * Pure and framework-free so it can be unit tested directly.
 */
export function buildCopyTitle(title: string, maxLength = 200): string {
  const match = title.match(/^(.*)\s\(Copy(?:\s(\d+))?\)$/);
  const base = match ? match[1] : title;
  const nextNumber = match ? Number(match[2] ?? "1") + 1 : 1;
  const suffix = nextNumber === 1 ? " (Copy)" : ` (Copy ${nextNumber})`;

  const room = maxLength - suffix.length;
  return `${base.length > room ? base.slice(0, room).trimEnd() : base}${suffix}`;
}
