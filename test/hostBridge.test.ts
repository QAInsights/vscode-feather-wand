import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAutoBridge, createJcefBridge, type HostMessage } from '../src/webview/bridge/hostBridge';

describe('HostBridge', () => {
  const g = globalThis as unknown as {
    window?: Record<string, unknown>;
  };

  let prevWindow: Record<string, unknown> | undefined;

  beforeEach(() => {
    prevWindow = g.window;
  });

  afterEach(() => {
    if (prevWindow === undefined) {
      delete g.window;
    } else {
      g.window = prevWindow;
    }
  });

  it('reads and merges VS Code webview state using one API acquisition', () => {
    let storedState: Record<string, unknown> = { sidebarOpen: true };
    let acquireCount = 0;
    g.window = {
      acquireVsCodeApi: () => {
        acquireCount += 1;
        return {
          postMessage: () => {},
          getState: () => storedState,
          setState: (state: Record<string, unknown>) => {
            storedState = state;
          },
        };
      },
    };

    const bridge = createAutoBridge();
    expect(bridge.hostKind).toBe('vscode');
    expect(bridge.getState?.()).toEqual({ sidebarOpen: true });

    bridge.setState?.({ composerHeight: 144 });

    expect(storedState).toEqual({ sidebarOpen: true, composerHeight: 144 });
    expect(acquireCount).toBe(1);
  });

  it('routes outbound and inbound messages through createJcefBridge', () => {
    const outbound: string[] = [];
    const fakeWindow: Record<string, unknown> = {
      __featherWandJcefPost: (json: string) => outbound.push(json),
    };
    g.window = fakeWindow;

    const bridge = createJcefBridge();
    expect(bridge.hostKind).toBe('intellij-jcef');

    const received: HostMessage[] = [];
    const unsubscribe = bridge.subscribe((msg) => received.push(msg));

    bridge.postMessage({ type: 'ready' });
    bridge.postMessage({ type: 'recheckRuntime' });
    expect(outbound).toHaveLength(2);
    expect(JSON.parse(outbound[0])).toEqual({ type: 'ready' });
    expect(JSON.parse(outbound[1])).toEqual({ type: 'recheckRuntime' });

    const deliver = fakeWindow.__featherWandReceive as (payload: string | HostMessage) => void;
    expect(typeof deliver).toBe('function');

    deliver(JSON.stringify({ type: 'status', message: 'Connected' }));
    deliver({ type: 'spendUpdated', spend: { total: 0 } });
    expect(received).toHaveLength(2);
    expect(received[0].type).toBe('status');
    expect(received[1].type).toBe('spendUpdated');

    unsubscribe();
    deliver({ type: 'status', message: 'Ignored after unsubscribe' });
    expect(received).toHaveLength(2);
  });

  it('falls back to cefQuery when __featherWandJcefPost is absent', () => {
    const requests: string[] = [];
    g.window = {
      cefQuery: (opts: { request: string }) => requests.push(opts.request),
    };

    const bridge = createAutoBridge();
    expect(bridge.hostKind).toBe('intellij-jcef');
    bridge.postMessage({ type: 'getSpend' });
    expect(requests).toHaveLength(1);
    expect(JSON.parse(requests[0])).toEqual({ type: 'getSpend' });
  });

  it('falls back to standalone bridge when no host API is present', () => {
    g.window = {};

    const bridge = createAutoBridge();
    expect(bridge.hostKind).toBe('standalone');
    const unsub = bridge.subscribe(() => {});
    bridge.postMessage({ type: 'ready' });
    unsub();
  });
});
