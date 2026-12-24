import { describe, expect, it } from 'vitest';
import { nextMenuIndex } from '../src/webview/lib/useMenuKeyboard';

describe('next menu index', () => {
  it('wraps and skips disabled menu items', () => {
    const enabledItems = [true, false, true, true];
    expect(nextMenuIndex(0, 1, enabledItems)).toBe(2);
    expect(nextMenuIndex(3, 1, enabledItems)).toBe(0);
    expect(nextMenuIndex(2, -1, enabledItems)).toBe(0);
    expect(nextMenuIndex(0, -1, enabledItems)).toBe(3);
  });

  it('chooses the first or last item when focus is outside the menu', () => {
    const enabledItems = [true, false, true];
    expect(nextMenuIndex(-1, 1, enabledItems)).toBe(0);
    expect(nextMenuIndex(-1, -1, enabledItems)).toBe(2);
    expect(nextMenuIndex(-1, 1, [false, false])).toBe(-1);
  });
});
