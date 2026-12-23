import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => {
  class EventEmitter<T> {
    event = () => ({ dispose: () => {} });
    fire(_val: T) {}
  }
  return {
    EventEmitter,
    Disposable: class {
      constructor(private readonly fn: () => void) {}
      dispose() { this.fn(); }
    },
    FileType: { File: 1 },
    FileChangeType: { Changed: 1 },
    FileSystemError: {
      Unavailable: (msg: string) => new Error(msg),
      NoPermissions: (msg: string) => new Error(msg),
    },
    Uri: {
      from: (parts: { scheme: string; path: string; query?: string }) => ({
        scheme: parts.scheme,
        path: parts.path,
        query: parts.query ?? '',
        toString: () => `${parts.scheme}:${parts.path}${parts.query ? `?${parts.query}` : ''}`,
      }),
    },
  };
});

import type { DaemonClient } from '../src/daemon/daemonClient';
import { GroovyScriptProvider, parseScriptUri } from '../src/editors/groovyScriptProvider';

describe('GroovyScriptProvider', () => {
  it('encodes and parses owning planPath in script URIs', () => {
    const planA = path.resolve('/tmp/plans/plan-a.jmx');
    const planB = path.resolve('/tmp/plans/plan-b.jmx');
    const uriA = GroovyScriptProvider.uriFor('0/1/2', 'groovy', planA);
    const uriB = GroovyScriptProvider.uriFor('0/1/2', 'groovy', planB);

    expect(uriA.toString()).not.toBe(uriB.toString());
    expect(parseScriptUri(uriA)).toEqual({ elementId: '0/1/2', planPath: planA });
    expect(parseScriptUri(uriB)).toEqual({ elementId: '0/1/2', planPath: planB });
  });

  it('activates the owning plan before saving a script and refuses mismatched plans', async () => {
    const planA = path.resolve('/tmp/plans/plan-a.jmx');
    const planB = path.resolve('/tmp/plans/plan-b.jmx');
    const setElementScript = vi.fn().mockResolvedValue({});
    const getPlan = vi.fn().mockResolvedValue({ planPath: planA });
    const ensurePlanActive = vi.fn().mockResolvedValue({
      getPlan,
      setElementScript,
    } as unknown as DaemonClient);

    const provider = new GroovyScriptProvider(ensurePlanActive);
    const uriA = GroovyScriptProvider.uriFor('0/1', 'groovy', planA);
    await provider.writeFile(uriA, Buffer.from('log.info("A")', 'utf8'));

    expect(ensurePlanActive).toHaveBeenCalledWith(planA);
    expect(setElementScript).toHaveBeenCalledWith('0/1', 'log.info("A")');

    // If daemon's active plan does not match the URI's owning plan, refuse to write
    getPlan.mockResolvedValueOnce({ planPath: planB });
    await expect(provider.writeFile(uriA, Buffer.from('oops', 'utf8'))).rejects.toThrow(/Refusing to save script/i);
  });
});
