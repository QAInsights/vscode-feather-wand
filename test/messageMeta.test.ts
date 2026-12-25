import { describe, expect, it } from 'vitest';
import { relativeTime, replySource } from '../src/webview/lib/messageMeta';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('relativeTime', () => {
  it('matches the wording of the JMeter plugin', () => {
    const now = new Date(2026, 11, 25, 12).getTime();
    expect(relativeTime(now + MINUTE, now)).toBe('just now');
    expect(relativeTime(now - MINUTE + 1, now)).toBe('just now');
    expect(relativeTime(now - MINUTE, now)).toBe('1m ago');
    expect(relativeTime(now - 2 * HOUR, now)).toBe('2h ago');
    expect(relativeTime(now - 6 * DAY, now)).toBe('6d ago');
    expect(relativeTime(now - 7 * DAY, now)).toBe('Dec 18, 2026');
  });
});

describe('replySource', () => {
  const models = [{ id: 'openai:gpt-5.4-nano', displayName: 'GPT-5.4 nano' }];

  it('names the model and mode', () => {
    expect(replySource('openai:gpt-5.4-nano', models, 'agent')).toBe('GPT-5.4 nano · Agent');
    expect(replySource('ollama:llama3:8b', models, 'chat')).toBe('llama3:8b · Chat');
    expect(replySource('', models, 'chat')).toBe('');
  });
});
