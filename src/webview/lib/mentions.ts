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
): { text: string; caret: number } {
  const end = caret + (text.slice(caret).match(/^\S*/)?.[0].length ?? 0);
  const replacement = /\s$/.test(insert) ? insert : `${insert} `;
  const nextText = `${text.slice(0, start)}${replacement}${text.slice(end)}`;
  return { text: nextText, caret: text.slice(0, start).length + replacement.length };
}

export function cycleIndex(count: number, index: number, delta: number): number {
  if (count <= 0) return 0;
  return ((index + delta) % count + count) % count;
}
