export function findMentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const end = Math.max(0, Math.min(text.length, Math.trunc(caret)));
  for (let start = end - 1; start >= 0; start--) {
    if (text[start] !== '@' || (start > 0 && !/\s/.test(text[start - 1]))) continue;
    const query = text.slice(start, end);
    if (/[\r\n]/.test(query) || query.length > 60) return null;
    return { start, query };
  }
  return null;
}

export function applyMention(
  text: string,
  start: number,
  caret: number,
  insert: string,
  cmd = insert,
): { text: string; caret: number } {
  const suffix = text.slice(caret).match(/^[\w-]*/)![0];
  const shouldReplaceSuffix = cmd
    .trim()
    .toLowerCase()
    .startsWith((text.slice(start, caret) + suffix).toLowerCase());
  const end = shouldReplaceSuffix ? caret + suffix.length : caret;
  const replacement = /\s$/.test(insert) ? insert : `${insert} `;
  const nextText = `${text.slice(0, start)}${replacement}${text.slice(end)}`;
  return { text: nextText, caret: text.slice(0, start).length + replacement.length };
}

export function cycleIndex(count: number, index: number, delta: number): number {
  if (count <= 0) return 0;
  return ((index + delta) % count + count) % count;
}
