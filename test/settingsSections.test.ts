import { describe, expect, it } from 'vitest';
import { SETTINGS_SECTIONS, shouldEscapeLeaveSettings } from '../src/webview/components/settings/sections';

describe('settings sections', () => {
  it('lists sections in the expected order and labels', () => {
    expect(SETTINGS_SECTIONS.map(({ id, label }) => [id, label])).toEqual([
      ['general', 'General'],
      ['providers', 'AI providers'],
      ['connectors', 'Connectors'],
      ['prompts', 'Prompts'],
      ['quickReplies', 'Quick replies'],
      ['spending', 'Spending'],
      ['jmeter', 'JMeter'],
    ]);
  });

  it('requires a runtime for every section except providers and JMeter', () => {
    expect(SETTINGS_SECTIONS.filter(({ needsRuntime }) => !needsRuntime).map(({ id }) => id)).toEqual([
      'providers',
      'jmeter',
    ]);
  });

  it('uses unique section ids', () => {
    const ids = SETTINGS_SECTIONS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('shouldEscapeLeaveSettings', () => {
  it('keeps settings open for populated input controls', () => {
    expect(shouldEscapeLeaveSettings({ tagName: 'INPUT', value: 'filter' })).toBe(false);
    expect(shouldEscapeLeaveSettings({ tagName: 'TEXTAREA', value: 'draft' })).toBe(false);
    expect(shouldEscapeLeaveSettings({ tagName: 'SELECT', value: 'selected' })).toBe(false);
  });

  it('allows Escape from empty inputs and other targets', () => {
    expect(shouldEscapeLeaveSettings({ tagName: 'INPUT', value: '' })).toBe(true);
    expect(shouldEscapeLeaveSettings({ tagName: 'BUTTON', value: '' })).toBe(true);
    expect(shouldEscapeLeaveSettings(null)).toBe(true);
  });
});
