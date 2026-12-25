import * as http from 'node:http';
import { describe, expect, it } from 'vitest';
import { consumeSseBuffer, DaemonClient } from '../src/daemon/daemonClient';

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

describe('DaemonClient', () => {
  it('returns each plan it opens when several open at once', async () => {
    let loaded = '';
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        loaded = (JSON.parse(body) as { path: string }).path;
        setTimeout(() => res.end(JSON.stringify({ planPath: loaded })), 20);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const client = new DaemonClient({ url: `http://127.0.0.1:${port}`, token: 't' });
    const plans = await Promise.all([client.openPlan('/a.jmx'), client.openPlan('/b.jmx')]);
    expect(plans.map((plan) => plan.planPath)).toEqual(['/a.jmx', '/b.jmx']);
    server.close();
  });

  it('fails a request when the daemon dies partway through a response', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Length': 100 });
      res.write('{"partial":');
      setTimeout(() => res.destroy(), 20);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const client = new DaemonClient({ url: `http://127.0.0.1:${port}`, token: 't' });
    await expect(client.getPlan(false)).rejects.toThrow();
    server.close();
  });
});
