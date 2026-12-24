import { describe, expect, it } from 'vitest';
import { applyMention, cycleIndex, findMentionQuery } from '../src/webview/lib/mentions';

describe('findMentionQuery', () => {
  it('finds a mention at the start of the text', () => {
    expect(findMentionQuery('@this', 5)).toEqual({ start: 0, query: '@this' });
  });

  it('finds a mention after other text', () => {
    expect(findMentionQuery('hello @th', 9)).toEqual({ start: 6, query: '@th' });
  });

  it('does not match an email address', () => {
    expect(findMentionQuery('a@b', 3)).toBeNull();
  });

  it('does not match across a newline', () => {
    const text = 'hello @prompt\nname';
    expect(findMentionQuery(text, text.length)).toBeNull();
  });

  it('keeps spaces in prompt name queries', () => {
    const text = 'type @prompts Some name';
    expect(findMentionQuery(text, text.length)).toEqual({ start: 5, query: '@prompts Some name' });
  });
});

describe('applyMention', () => {
  it('adds a trailing space when the caret is at the end of the text', () => {
    expect(applyMention('hello @th', 6, 9, '@this')).toEqual({
      text: 'hello @this ',
      caret: 12,
    });
  });

  it('replaces the rest of the token after the caret', () => {
    expect(applyMention('@testplan', 0, 3, '@testplan')).toEqual({
      text: '@testplan ',
      caret: 10,
    });
  });

  it('keeps punctuation and following text after a command', () => {
    expect(applyMention('@sla, foo', 0, 4, '@sla')).toEqual({
      text: '@sla , foo',
      caret: 5,
    });
  });

  it('keeps a word after a typed @ when it is not part of the selected command', () => {
    expect(applyMention('@word', 0, 1, '@sla')).toEqual({
      text: '@sla word',
      caret: 5,
    });
  });

  it('uses the command name rather than prompt body text to match the suffix', () => {
    expect(applyMention('@prompts Some', 0, 9, 'Prompt body', '@prompts Some')).toEqual({
      text: 'Prompt body ',
      caret: 12,
    });
  });

  it('does not add another space when the item already ends with whitespace', () => {
    expect(applyMention('@prompts Foo', 0, 12, '@prompts Foo ')).toEqual({
      text: '@prompts Foo ',
      caret: 13,
    });
  });
});

describe('cycleIndex', () => {
  it('wraps in both directions', () => {
    expect(cycleIndex(3, 2, 1)).toBe(0);
    expect(cycleIndex(3, 0, -1)).toBe(2);
    expect(cycleIndex(0, 0, 1)).toBe(0);
  });
});
