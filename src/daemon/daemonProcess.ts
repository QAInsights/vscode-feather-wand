import { spawn, type ChildProcess } from 'node:child_process';
import * as path from 'node:path';
import * as readline from 'node:readline';
import { DAEMON_START_TIMEOUT_MS } from './daemonState';
import type { DaemonHandshake, RuntimeStatus } from './types';

export interface DaemonProcessOptions {
  runtime: RuntimeStatus;
  initialPlan?: string;
  handshakeTimeoutMs?: number;
  onLog?: (line: string) => void;
  /** `isCrash` is true when a running daemon exits without `stop()` being called. */
  onExit?: (code: number | null, signal: NodeJS.Signals | null, isCrash: boolean) => void;
}

/**
 * Spawns and supervises the headless Feather Wand JVM daemon process.
 * Reads the single JSON handshake line on stdout, pipes stderr to logs,
 * and uses `--watch-stdin` so no orphan JVM survives if VS Code exits.
 */
export class DaemonProcess {
  private proc: ChildProcess | null = null;
  private handshakeInfo: DaemonHandshake | null = null;

  get handshake(): DaemonHandshake | null {
    return this.handshakeInfo;
  }

  get isRunning(): boolean {
    return this.proc !== null && this.proc.exitCode === null && !this.proc.killed;
  }

  async start(options: DaemonProcessOptions): Promise<DaemonHandshake> {
    if (!options.runtime.ready || !options.runtime.javaPath || !options.runtime.jmeterHome || !options.runtime.daemonJar) {
      throw new Error(`Feather Wand runtime is not ready: ${options.runtime.issues.join(' ')}`);
    }
    const { javaPath, jmeterHome, daemonJar } = options.runtime;
    const classpath = [
      daemonJar,
      path.join(jmeterHome, 'lib', '*'),
      path.join(jmeterHome, 'lib', 'ext', '*'),
    ].join(path.delimiter);

    const args = [
      '-Djava.awt.headless=true',
      '-Dslf4j.internal.verbosity=ERROR',
      '-cp',
      classpath,
      'org.qainsights.jmeter.ai.daemon.FeatherWandDaemonMain',
      '--jmeter-home',
      jmeterHome,
      '--port',
      '0',
      '--watch-stdin',
    ];
    if (options.initialPlan) {
      args.push('--plan', options.initialPlan);
    }

    const timeoutMs = options.handshakeTimeoutMs ?? DAEMON_START_TIMEOUT_MS;
    options.onLog?.(`Starting daemon: ${javaPath} ${args.join(' ')}`);
    const proc = spawn(javaPath, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = proc;

    const stderrLines: string[] = [];
    if (proc.stderr) {
      const rlErr = readline.createInterface({ input: proc.stderr });
      rlErr.on('line', (line) => {
        stderrLines.push(line);
        if (stderrLines.length > 50) {
          stderrLines.shift();
        }
        options.onLog?.(`[stderr] ${line}`);
      });
    }

    const handshake = await new Promise<DaemonHandshake>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.stop();
          const meaningful = stderrLines.filter((l) => !l.trim().startsWith('SLF4J(')).slice(-10);
          const detail =
            meaningful.length > 0
              ? meaningful.join('\n')
              : 'The JVM was still starting up. Check the "Feather Wand" Output channel and retry.';
          reject(
            new Error(
              `Timed out waiting for Feather Wand daemon handshake after ${Math.round(timeoutMs / 1000)}s.\n${detail}`,
            ),
          );
        }
      }, timeoutMs);

      if (proc.stdout) {
        const rlOut = readline.createInterface({ input: proc.stdout });
        rlOut.on('line', (line) => {
          const safeLine = line.replace(/"token"\s*:\s*"[^"]*"/, '"token":"[REDACTED]"');
          options.onLog?.(`[stdout] ${safeLine}`);
          if (settled) {
            return;
          }
          const trimmed = line.trim();
          if (trimmed.startsWith('{') && trimmed.includes('"ready"')) {
            try {
              const parsed = JSON.parse(trimmed) as DaemonHandshake;
              if (parsed.ready && parsed.url && parsed.token) {
                settled = true;
                clearTimeout(timer);
                this.handshakeInfo = parsed;
                resolve(parsed);
              }
            } catch {
              // ignore non-JSON diagnostic lines
            }
          }
        });
      }

      proc.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          if (this.proc === proc) this.proc = null;
          reject(err);
        }
      });

      proc.on('exit', (code, signal) => {
        const isCurrent = this.proc === proc;
        const isCrash = isCurrent && this.handshakeInfo !== null;
        if (isCurrent) {
          this.proc = null;
          this.handshakeInfo = null;
        }
        options.onExit?.(code, signal, isCrash);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`Feather Wand daemon exited prematurely (code=${code}, signal=${signal}).\n${stderrLines.slice(-15).join('\n')}`));
        }
      });
    });

    return handshake;
  }

  async stop(): Promise<void> {
    const proc = this.proc;
    const info = this.handshakeInfo;
    this.proc = null;
    this.handshakeInfo = null;
    if (!proc) {
      return;
    }
    if (info) {
      try {
        await fetch(`${info.url}/api/v1/shutdown`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${info.token}` },
          signal: AbortSignal.timeout(2000),
        });
      } catch {
        // fall through to stdin close / kill
      }
    }
    try {
      proc.stdin?.end();
    } catch {
      // ignore
    }
    await new Promise<void>((resolve) => {
      if (proc.exitCode !== null) {
        resolve();
        return;
      }
      const killTimer = setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 2500);
      proc.once('exit', () => {
        clearTimeout(killTimer);
        resolve();
      });
    });
  }
}
