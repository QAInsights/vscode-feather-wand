import { describe, expect, it } from 'vitest';
import { nextFocusIndex } from '../src/webview/lib/focusTrap';

describe('nextFocusIndex', () => {
  it('wraps forward and backward', () => {
    expect(nextFocusIndex(3, 2, false)).toBe(0);
    expect(nextFocusIndex(3, 0, true)).toBe(2);
  });

  it('starts at either end when current is -1', () => {
    expect(nextFocusIndex(3, -1, false)).toBe(0);
    expect(nextFocusIndex(3, -1, true)).toBe(2);
  });

  it('keeps the sole focusable item selected', () => {
    expect(nextFocusIndex(1, 0, false)).toBe(0);
    expect(nextFocusIndex(1, 0, true)).toBe(0);
  });
});
