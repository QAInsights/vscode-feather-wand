import { describe, expect, it } from 'vitest';
import { describeProviderTest } from '../src/webview/lib/providerTestMessage';

const result = (overrides: Partial<Parameters<typeof describeProviderTest>[0]> = {}) => ({
  ok: false,
  outcome: 'REFUSED',
  modelCount: 0,
  reason: '',
  ...overrides,
});

describe('describeProviderTest', () => {
  it('uses a sentence with singular and plural model counts', () => {
    expect(describeProviderTest(result({ ok: true, outcome: 'OK', modelCount: 1 }), 'OPENAI', 'OpenAI'))
      .toBe('Connected. 1 model found.');
    expect(describeProviderTest(result({ ok: true, outcome: 'OK', modelCount: 3 }), 'OPENAI', 'OpenAI'))
      .toBe('Connected. 3 models found.');
  });

  it('uses the saved confirmation without exposing an internal path', () => {
    expect(describeProviderTest(result({ ok: true, outcome: 'SAVED' }), 'OPENAI', 'OpenAI')).toBe('Saved.');
  });

  it('uses Ollama-specific guidance without showing outcome codes', () => {
    expect(describeProviderTest(result({ outcome: 'NO_MODELS' }), 'OLLAMA', 'Ollama'))
      .toBe('Ollama is running but has no models. Run ollama pull deepseek-r1:1.5b, then test again.');
    expect(describeProviderTest(result({ outcome: 'HTTP_ERROR' }), 'OLLAMA', 'Ollama'))
      .toBe('Got an HTTP error from the Ollama URL. Check the server or proxy.');
  });

  it('adds a trimmed reason once, with terminal punctuation', () => {
    expect(describeProviderTest(result({ outcome: 'NETWORK_ERROR', reason: '  DNS failure  ' }), 'OPENAI', 'OpenAI'))
      .toBe('Could not reach OpenAI. DNS failure.');
    expect(describeProviderTest(result({ outcome: 'NETWORK_ERROR', reason: 'DNS failure.' }), 'OPENAI', 'OpenAI'))
      .toBe('Could not reach OpenAI. DNS failure.');
  });
});
