import { describe, expect, it } from 'vitest';
import { clampComposerHeight, composerMaxHeight, COMPOSER_MIN_HEIGHT } from '../src/webview/lib/composerHeight';

describe('composer height', () => {
  it('clamps heights below the minimum', () => {
    expect(clampComposerHeight(20, 800)).toBe(COMPOSER_MIN_HEIGHT);
  });

  it('clamps heights above the viewport maximum', () => {
    expect(composerMaxHeight(800)).toBe(400);
    expect(clampComposerHeight(600, 800)).toBe(400);
  });

  it('rounds heights within the allowed range', () => {
    expect(clampComposerHeight(121.6, 800)).toBe(122);
  });

  it('keeps the half-window cap while respecting available pane space', () => {
    expect(composerMaxHeight(800, 160)).toBe(160);
    expect(clampComposerHeight(180, 800, 160)).toBe(160);
  });

  it('allows the textarea height to shrink below its normal minimum when needed', () => {
    expect(composerMaxHeight(800, 28)).toBe(28);
    expect(clampComposerHeight(44, 800, 28)).toBe(28);
  });

  it('keeps a tiny viewport usable at the minimum height', () => {
    expect(composerMaxHeight(20)).toBe(COMPOSER_MIN_HEIGHT);
    expect(clampComposerHeight(30, 20)).toBe(COMPOSER_MIN_HEIGHT);
    expect(clampComposerHeight(100, 20)).toBe(COMPOSER_MIN_HEIGHT);
  });
});
