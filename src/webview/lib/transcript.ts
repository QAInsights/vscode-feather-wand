import type { TranscriptEntry } from '../webviewTypes';

export function splitNextSuggestions(text: string): { text: string; suggestions: string[] } {
  const suggestions: string[] = [];
  const strippedText = text
    .replace(/(?:\s*<next>(?:(?!<next>)[\s\S])*?<\/next>)+\s*$/i, (block) => {
      for (const match of block.matchAll(/<next>((?:(?!<next>)[\s\S])*?)<\/next>/gi)) {
        const trimmed = match[1].trim();
        if (trimmed && !suggestions.includes(trimmed)) {
          suggestions.push(trimmed);
        }
      }
      return '';
    })
    .trimEnd();
  return { text: strippedText, suggestions };
}

export function visibleSuggestions(suggestions: string[] | undefined, hideFirst: boolean): string[] {
  const items = suggestions ?? [];
  return hideFirst ? items.slice(1) : items;
}

export function isWaitingOnUser(entry: TranscriptEntry): boolean {
  return (
    entry.question?.status === 'pending' ||
    entry.confirm?.status === 'pending' ||
    entry.review?.status === 'pending'
  );
}
