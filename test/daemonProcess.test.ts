import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DaemonProcess } from '../src/daemon/daemonProcess';
import type { RuntimeStatus } from '../src/daemon/types';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

function fakeRuntime(script: string): RuntimeStatus {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fw-daemon-'));
  dirs.push(dir);
  const java = path.join(dir, 'java');
  fs.writeFileSync(java, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  return {
    ready: true, javaPath: java, javaVersion: 17, javaSource: 'setting', jmeterHome: dir, jmeterSource: 'setting',
    daemonJar: path.join(dir, 'jmeter-agent-4.1.1.jar'), jarSource: 'setting', issues: [],
  };
}
const HANDSHAKE = `echo '{"ready":true,"port":1,"token":"t","url":"http://127.0.0.1:1","mcpUrl":"","version":"4.1.1"}'`;

describe.skipIf(process.platform === 'win32')('DaemonProcess exits', () => {
  it('reports a crash when a running daemon exits by itself', async () => {
    const onExit = vi.fn();
    const daemon = new DaemonProcess();
    await daemon.start({ runtime: fakeRuntime(`${HANDSHAKE}\nsleep 0.2\nexit 3`), onExit });
    await vi.waitFor(() => expect(onExit).toHaveBeenCalledWith(3, null, true));
    expect(daemon.isRunning).toBe(false);
  });

  it('does not report a crash when the daemon is stopped', async () => {
    const onExit = vi.fn();
    const daemon = new DaemonProcess();
    await daemon.start({ runtime: fakeRuntime(`${HANDSHAKE}\ncat >/dev/null`), onExit });
    await daemon.stop();
    expect(onExit.mock.calls[0][2]).toBe(false);
  });

  it('keeps a new daemon when the old process exits late', async () => {
    const daemon = new DaemonProcess();
    const first = daemon.start({ runtime: fakeRuntime('sleep 0.4'), handshakeTimeoutMs: 100 });
    await expect(first).rejects.toThrow(/Timed out/);
    await daemon.start({ runtime: fakeRuntime(`${HANDSHAKE}\ncat >/dev/null`) });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(daemon.isRunning).toBe(true);
    await daemon.stop();
  });
});
