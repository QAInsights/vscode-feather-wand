import { describe, expect, it } from 'vitest';
import {
  daemonStatusText,
  describeSetupFailure,
  describeStartFailure,
  type DaemonState,
} from '../src/daemon/daemonState';
import type { RuntimeStatus } from '../src/daemon/types';
import { connectionStatus, daemonIndicator, SLOW_START_MS, startupView, type Connection } from '../src/webview/lib/startupView';

const runtime: RuntimeStatus = {
  ready: true,
  javaPath: '/usr/bin/java',
  javaVersion: 17,
  javaSource: 'path',
  jmeterHome: '/opt/apache-jmeter-5.6.3',
  jmeterSource: 'env',
  daemonJar: '/opt/apache-jmeter-5.6.3/lib/ext/jmeter-agent-4.1.1.jar',
  jarSource: 'jmeter-ext',
  issues: [],
};
const view = (daemon: DaemonState, connection: Connection = { step: 'daemon' }, elapsedMs = 0) =>
  startupView(daemon, connection, 'shop.jmx', elapsedMs);
const statuses = (...args: Parameters<typeof view>) => view(...args).steps.map((step) => step.status);

describe('startup steps', () => {
  it('follows the start as each stage finishes', () => {
    expect(statuses({ phase: 'checking' })).toEqual(['now', 'todo', 'todo', 'todo']);
    expect(statuses({ phase: 'starting', runtime })).toEqual(['done', 'now', 'todo', 'todo']);
    expect(statuses({ phase: 'ready', runtime }, { step: 'plan' })).toEqual(['done', 'done', 'now', 'todo']);
    expect(statuses({ phase: 'ready', runtime }, { step: 'data' })).toEqual(['done', 'done', 'done', 'now']);
    expect(view({ phase: 'starting', runtime }).steps[0].note).toBe('Java 17 · JMeter 5.6.3 · plugin 4.1.1');
  });

  it('offers a restart only once the start is slow', () => {
    const ids = (ms: number) => view({ phase: 'starting', runtime }, { step: 'daemon' }, ms).actions.map((a) => a.id);
    expect(ids(SLOW_START_MS - 1)).toEqual(['log']);
    expect(ids(SLOW_START_MS)).toEqual(['log', 'restart']);
  });

  it('shows real download sizes and skips parts that are installed', () => {
    const missing = { ...runtime, ready: false, jmeterHome: null, daemonJar: null };
    const setup = { step: 'jmeter' as const, receivedBytes: 43_700_000, totalBytes: 87_414_762 };
    expect(view({ phase: 'setup', runtime: missing, setup }).steps[1]).toMatchObject({ note: '44 of 87 MB', percent: 50 });
    const labels = view({ phase: 'setup', runtime: { ...missing, jmeterHome: '/opt/jmeter' } }).steps.map((s) => s.label);
    expect(labels).toEqual(['Check Java', 'Download the Feather Wand plugin', 'Start JMeter and open shop.jmx']);
  });

  it('asks for Java before offering a download', () => {
    const oldJava = view({ phase: 'needsRuntime', runtime: { ...runtime, javaVersion: 11, jmeterHome: null } });
    expect(oldJava.title).toBe('Java 17 or newer is needed');
    expect(oldJava.actions.map((a) => a.id)).toEqual(['retry', 'chooseJava']);
    const noJMeter = view({ phase: 'needsRuntime', runtime: { ...runtime, jmeterHome: null } });
    expect(noJMeter.actions[0].id).toBe('install');
  });

  it('retries a failed setup by downloading and a failed start by restarting', () => {
    const setup = view({ phase: 'failed', runtime: { ...runtime, jmeterHome: null }, failure: describeSetupFailure('ENOSPC', 'unpack') });
    expect(setup.actions[0].id).toBe('install');
    expect(setup.steps.map((s) => s.status)).toEqual(['done', 'done', 'failed', 'todo']);
    const start = view({ phase: 'failed', runtime, elapsedMs: 1200, failure: describeStartFailure('x\nboom', runtime) });
    expect(start.actions[0].id).toBe('restart');
    expect(start.steps[1]).toMatchObject({ status: 'failed', note: 'Stopped after 1s' });
  });

  it('separates a plan that cannot open from a JMeter problem', () => {
    const connection: Connection = { step: 'failed', failedAt: 'plan', error: 'Bad plan' };
    const daemon: DaemonState = { phase: 'ready', runtime };
    expect(view(daemon, connection).title).toBe('Could not open shop.jmx');
    expect(connectionStatus(daemon, connection)).toBe('blocked');
    expect(daemonIndicator(daemon).kind).toBe('ok');
  });
});

describe('daemon status', () => {
  it('waits while starting and blocks once the user has to act', () => {
    expect(connectionStatus({ phase: 'starting' }, { step: 'daemon' })).toBe('starting');
    expect(connectionStatus({ phase: 'ready' }, { step: 'data' })).toBe('starting');
    expect(connectionStatus({ phase: 'ready' }, { step: 'connected' })).toBe('ready');
    expect(connectionStatus({ phase: 'stopped' }, { step: 'connected' })).toBe('blocked');
  });

  it('reports download progress in the status text', () => {
    expect(daemonStatusText({ phase: 'setup', setup: { step: 'jmeter', receivedBytes: 62, totalBytes: 100 } })).toBe(
      'Downloading JMeter 62%',
    );
  });
});

describe('start failures', () => {
  const crash = (stderr: string) =>
    describeStartFailure(`Feather Wand daemon exited prematurely (code=1, signal=null).\n${stderr}`, runtime);

  it('names a missing JMeter file and picks the root cause', () => {
    const failure = crash(
      'Exception in thread "main" java.lang.NoClassDefFoundError: org/apache/jmeter/util/JMeterUtils\n\tat a.b(C.java:1)\nCaused by: java.lang.ClassNotFoundException: org.apache.jmeter.util.JMeterUtils\n\t... 1 more',
    );
    expect(failure.summary).toBe('A JMeter file may be missing from /opt/apache-jmeter-5.6.3.');
    expect(failure.excerpt).toBe('java.lang.ClassNotFoundException: org.apache.jmeter.util.JMeterUtils');
  });

  it('recognises an unusable plugin, Java and a timeout', () => {
    expect(crash('Error: Could not find or load main class org.qainsights.jmeter.ai.daemon.FeatherWandDaemonMain\nCaused by: java.lang.ClassNotFoundException: org.qainsights.jmeter.ai.daemon.FeatherWandDaemonMain').summary).toMatch(/plugin file/);
    expect(describeStartFailure('spawn /usr/bin/java ENOENT', runtime).summary).toBe('Java could not be run from /usr/bin/java.');
    expect(describeStartFailure('Timed out waiting for Feather Wand daemon handshake after 90s.\nx', runtime).summary).toMatch(/90 seconds/);
  });
});
