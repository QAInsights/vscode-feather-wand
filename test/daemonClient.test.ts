import { describe, expect, it } from 'vitest';
import { consumeSseBuffer } from '../src/daemon/daemonClient';

describe('consumeSseBuffer', () => {
  it('parses LF-delimited SSE events', () => {
    const { events, rest } = consumeSseBuffer(
      'event: plan_changed\ndata: {"version":2}\n\nevent: chat_delta\ndata: {"delta":"hi"}\n\n',
    );
    expect(events).toEqual([
      { type: 'plan_changed', data: { version: 2 } },
      { type: 'chat_delta', data: { delta: 'hi' } },
    ]);
    expect(rest).toBe('');
  });

  it('parses CRLF-delimited SSE events', () => {
    const { events, rest } = consumeSseBuffer(
      'event: plan_changed\r\ndata: {"version":3}\r\n\r\nevent: chat_completed\r\ndata: {"turnId":"t1"}\r\n\r\n',
    );
    expect(events).toEqual([
      { type: 'plan_changed', data: { version: 3 } },
      { type: 'chat_completed', data: { turnId: 't1' } },
    ]);
    expect(rest).toBe('');
  });

  it('handles CRLF event boundaries split across chunks', () => {
    const first = consumeSseBuffer('event: chat_delta\r\ndata: {"delta":"hello"}\r');
    expect(first.events).toEqual([]);
    const second = consumeSseBuffer(first.rest + '\n\r\nevent: chat_delta\r\ndata: {"delta":" world"}\r\n\r\n');
    expect(second.events).toEqual([
      { type: 'chat_delta', data: { delta: 'hello' } },
      { type: 'chat_delta', data: { delta: ' world' } },
    ]);
    expect(second.rest).toBe('');
  });
});
