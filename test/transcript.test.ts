import { describe, expect, it } from 'vitest';
import type { TranscriptEntry } from '../src/webview/webviewTypes';
import { isWaitingOnUser } from '../src/webview/lib/transcript';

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
