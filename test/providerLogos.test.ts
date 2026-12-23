import { describe, expect, it } from 'vitest';
import { providerLogoKey } from '../src/webview/providerLogos';

describe('providerLogoKey', () => {
  it.each([
    ['free', 'featherwand'],
    ['anthropic', 'anthropic'],
    ['claude-code', 'anthropic'],
    ['openai', 'openai'],
    ['codex', 'openai'],
    ['google', 'gemini'],
    ['gemini', 'gemini'],
    ['deepseek', 'deepseek'],
    ['grok', 'grok'],
    ['meta', 'meta'],
    ['meta-muse', 'meta'],
    ['openrouter', 'openrouter'],
    ['opencode', 'opencode'],
    ['ollama', 'ollama'],
    ['apple', 'apple'],
    ['apple-on-device', 'apple'],
  ] as const)('maps %s to %s', (provider, expected) => {
    expect(providerLogoKey(provider)).toBe(expected);
  });

  it.each([
    ['ANTHROPIC', 'anthropic'],
    ['META_MUSE', 'meta'],
    ['APPLE_ON_DEVICE', 'apple'],
    ['CLAUDE_CODE', 'anthropic'],
    ['SMART_ROUTING', null],
  ] as const)('normalizes %s to %s', (provider, expected) => {
    expect(providerLogoKey(provider)).toBe(expected);
  });

  it.each(['bedrock', 'smart-routing', 'unknown', ''] as const)(
    'returns null for unsupported provider %s',
    (provider) => {
      expect(providerLogoKey(provider)).toBeNull();
    },
  );

  it('returns null for null and undefined', () => {
    expect(providerLogoKey(null)).toBeNull();
    expect(providerLogoKey(undefined)).toBeNull();
  });
});
