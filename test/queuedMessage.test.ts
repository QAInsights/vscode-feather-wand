import { describe, expect, it } from 'vitest';
import { appendQueuedMessage } from '../src/webview/lib/queuedMessage';

describe('appendQueuedMessage', () => {
  it('stores one queued message and joins additional messages with a blank line', () => {
    expect(appendQueuedMessage(null, ' first ')).toBe('first');
    expect(appendQueuedMessage('first', 'second')).toBe('first\n\nsecond');
  });

  it('ignores empty submissions', () => {
    expect(appendQueuedMessage('first', '  ')).toBe('first');
    expect(appendQueuedMessage(null, '  ')).toBeNull();
  });
});
