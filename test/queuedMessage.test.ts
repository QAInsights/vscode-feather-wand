import { describe, expect, it } from 'vitest';
import { appendQueuedMessage, type QueuedMessage } from '../src/webview/lib/queuedMessage';

const first: QueuedMessage = {
  text: 'first',
  expanded: 'first expanded',
  mode: 'chat',
  reviewMode: 'review',
  model: 'model-one',
};

describe('appendQueuedMessage', () => {
  it('keeps the first options and joins text and expansion with a blank line', () => {
    const second: QueuedMessage = {
      text: ' second ',
      expanded: 'second expanded',
      mode: 'agent',
      reviewMode: 'full-auto',
      model: 'model-two',
    };

    expect(appendQueuedMessage(null, { ...first, text: ' first ' })).toEqual(first);
    expect(appendQueuedMessage(first, second)).toEqual({
      ...first,
      text: 'first\n\nsecond',
      expanded: 'first expanded\n\nsecond expanded',
    });
  });

  it('ignores empty submissions', () => {
    expect(appendQueuedMessage(first, { ...first, text: '  ' })).toBe(first);
    expect(appendQueuedMessage(null, { ...first, text: '  ' })).toBeNull();
  });
});
