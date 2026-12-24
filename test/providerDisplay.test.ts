import { describe, expect, it } from 'vitest';
import {
  formatContext,
  formatModelPrice,
  providerState,
} from '../src/webview/lib/providerDisplay';

describe('providerState', () => {
  it('shows FREE as On when configured and Off otherwise', () => {
    expect(providerState({ id: 'FREE', configured: true }, null)).toBe('On');
    expect(providerState({ id: 'FREE', configured: false }, null)).toBe('Off');
  });

  it('shows OLLAMA as Running only after its successful test', () => {
    expect(providerState({ id: 'OLLAMA', configured: true }, null)).toBeNull();
    expect(
      providerState(
        { id: 'OLLAMA', configured: true },
        { providerId: 'OPENAI', result: { ok: true, outcome: 'CONNECTED' } },
      ),
    ).toBeNull();
    expect(
      providerState(
        { id: 'OLLAMA', configured: true },
        { providerId: 'OLLAMA', result: { ok: false, outcome: 'REFUSED' } },
      ),
    ).toBeNull();
    expect(
      providerState(
        { id: 'OLLAMA', configured: true },
        { providerId: 'OLLAMA', result: { ok: true, outcome: 'CONNECTED' } },
      ),
    ).toBe('Running');
    expect(
      providerState(
        { id: 'OLLAMA', configured: true },
        { providerId: 'OLLAMA', result: { ok: true, outcome: 'SAVED' } },
      ),
    ).toBeNull();
  });

  it('shows Saved for configured providers that are not FREE or OLLAMA', () => {
    expect(providerState({ id: 'OPENAI', configured: true }, null)).toBe('Saved');
    expect(providerState({ id: 'ANTHROPIC', configured: false }, null)).toBeNull();
  });
});

describe('formatContext', () => {
  it('formats empty, thousands, and millions of tokens', () => {
    expect(formatContext(0)).toBe('');
    expect(formatContext(33_000)).toBe('33k');
    expect(formatContext(200_000)).toBe('200k');
    expect(formatContext(1_000_000)).toBe('1M');
    expect(formatContext(1_500_000)).toBe('1.5M');
  });
});

describe('formatModelPrice', () => {
  it('labels free and local models and omits other zero-cost prices', () => {
    expect(formatModelPrice({ id: 'free:feather-wand', costIn: 0, costOut: 0 })).toBe('Free');
    expect(formatModelPrice({ id: 'ollama:llama3', costIn: 0, costOut: 0 })).toBe('Local');
    expect(formatModelPrice({ id: 'openai:gpt-4o', costIn: 0, costOut: 0 })).toBe('');
  });

  it('formats integer and decimal input/output costs', () => {
    expect(formatModelPrice({ id: 'openai:gpt-4o', costIn: 3, costOut: 15 })).toBe('$3 / $15');
    expect(formatModelPrice({ id: 'openai:gpt-4o-mini', costIn: 0.15, costOut: 0.6 }))
      .toBe('$0.15 / $0.60');
  });
});
