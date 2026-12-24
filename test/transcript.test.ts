import { describe, expect, it } from 'vitest';
import type { TranscriptEntry } from '../src/webview/webviewTypes';
import { isWaitingOnUser, splitNextSuggestions, visibleSuggestions } from '../src/webview/lib/transcript';

const entry = (overrides: Partial<TranscriptEntry>): TranscriptEntry => ({
  id: 'entry',
  role: 'assistant',
  text: '',
  ...overrides,
});

describe('isWaitingOnUser', () => {
  it('recognizes pending questions, confirmations, and reviews', () => {
    expect(isWaitingOnUser(entry({ question: { request: {} as never, status: 'pending' } }))).toBe(true);
    expect(isWaitingOnUser(entry({ confirm: { request: {} as never, status: 'pending' } }))).toBe(true);
    expect(isWaitingOnUser(entry({ review: { request: {} as never, status: 'pending' } }))).toBe(true);
  });

  it('does not classify completed interactions or ordinary streaming entries as waiting', () => {
    expect(isWaitingOnUser(entry({ streaming: true }))).toBe(false);
    expect(isWaitingOnUser(entry({ question: { request: {} as never, status: 'answered' } }))).toBe(false);
    expect(isWaitingOnUser(entry({ confirm: { request: {} as never, status: 'allowed' } }))).toBe(false);
    expect(isWaitingOnUser(entry({ review: { request: {} as never, status: 'applied' } }))).toBe(false);
  });
});

describe('splitNextSuggestions', () => {
  it('returns text without tags and trims trailing whitespace', () => {
    expect(splitNextSuggestions('A reply with spaces.  \n')).toEqual({
      text: 'A reply with spaces.',
      suggestions: [],
    });
  });

  it('extracts one trailing suggestion', () => {
    expect(splitNextSuggestions('Answer.\n\n<next>Follow up</next>')).toEqual({
      text: 'Answer.',
      suggestions: ['Follow up'],
    });
  });

  it('extracts several trailing suggestions in order', () => {
    expect(splitNextSuggestions('Answer.\n\n<next>First</next>\n<next> Second </next>')).toEqual({
      text: 'Answer.',
      suggestions: ['First', 'Second'],
    });
  });

  it('leaves next tags that are not at the end unchanged', () => {
    const text = '<next>Not at the end</next>\nAnswer.';
    expect(splitNextSuggestions(text)).toEqual({ text, suggestions: [] });
  });

  it('does not consume earlier literal next tags in the prose', () => {
    const text = 'Use `<next>` like this. More text.\n<next>Run it</next>';
    expect(splitNextSuggestions(text)).toEqual({
      text: 'Use `<next>` like this. More text.',
      suggestions: ['Run it'],
    });
  });
});

describe('visibleSuggestions', () => {
  it('hides only the first suggestion while the composer is empty', () => {
    expect(visibleSuggestions(['Shown in composer', 'Second'], true)).toEqual(['Second']);
    expect(visibleSuggestions(['Shown in composer', 'Second'], false)).toEqual([
      'Shown in composer',
      'Second',
    ]);
    expect(visibleSuggestions(undefined, true)).toEqual([]);
  });
});
