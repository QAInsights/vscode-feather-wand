import type { RuntimeStatus } from './types';

export type SetupStep = 'jmeter' | 'unpack' | 'plugin';

export interface SetupProgress {
  step: SetupStep;
  receivedBytes?: number;
  totalBytes?: number;
}

export interface DaemonFailure {
  /** Plain-language cause, shown to the user. */
  summary: string;
  /** The most useful line of the original error. */
  excerpt: string;
  detail: string;
  /** The setup step that failed, when the daemon never got as far as starting. */
  setupStep?: SetupStep;
}

/** Lifecycle of the one daemon shared by every Agent View in a VS Code window. */
export interface DaemonState {
  phase: 'idle' | 'checking' | 'setup' | 'starting' | 'ready' | 'needsRuntime' | 'failed' | 'stopped';
  /** Time spent in this start so far. A duration, because the webview's clock can differ on remote hosts. */
  elapsedMs?: number;
  runtime?: RuntimeStatus;
  setup?: SetupProgress;
  failure?: DaemonFailure;
}

export const DAEMON_START_TIMEOUT_MS = 90_000;

const DAEMON_CLASS = /org[./]qainsights[./]jmeter[./]ai/;

export function errorExcerpt(detail: string): string {
  const lines = detail
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('SLF4J(') && !line.startsWith('at '));
  const cause = lines.filter((line) => line.startsWith('Caused by:')).at(-1);
  const error = lines.slice(1).find((line) => /(Error|Exception)\b/.test(line));
  return (cause ?? error ?? lines.at(-1) ?? '')
    .replace(/^Caused by:\s*/, '')
    .replace(/^Exception in thread "[^"]*"\s*/, '');
}

export function describeStartFailure(detail: string, runtime?: RuntimeStatus): DaemonFailure {
  const excerpt = errorExcerpt(detail);
  const home = runtime?.jmeterHome ?? 'the JMeter folder';
  let summary = 'JMeter stopped before it was ready.';
  if (/^Timed out waiting/.test(detail)) {
    summary = `JMeter did not respond within ${DAEMON_START_TIMEOUT_MS / 1000} seconds.`;
  } else if (/\b(ENOENT|EACCES)\b/.test(detail)) {
    summary = `Java could not be run from ${runtime?.javaPath ?? 'the selected path'}.`;
  } else if (/UnsupportedClassVersionError/.test(detail)) {
    summary = 'This Java version is too old for JMeter or the Feather Wand plugin.';
  } else if (/OutOfMemoryError|Could not reserve enough space/.test(detail)) {
    summary = 'There was not enough memory to start JMeter.';
  } else if (/NoClassDefFoundError|ClassNotFoundException/.test(detail)) {
    summary = DAEMON_CLASS.test(excerpt)
      ? 'The Feather Wand plugin file could not be loaded.'
      : `A JMeter file may be missing from ${home}.`;
  }
  return { summary, excerpt, detail };
}

export function describeSetupFailure(detail: string, setupStep: SetupStep): DaemonFailure {
  let summary = 'The download could not be completed. Check your internet connection and try again.';
  if (/verification failed/.test(detail)) {
    summary = 'The downloaded file was incomplete or changed, so it was not used.';
  } else if (/HTTP 403|HTTP 429/.test(detail)) {
    summary = 'GitHub is limiting downloads from this network. Try again later.';
  } else if (/ENOSPC/.test(detail)) {
    summary = 'There is not enough disk space.';
  } else if (/does not contain FeatherWandDaemonMain|No jmeter-agent/.test(detail)) {
    summary = 'The latest Feather Wand plugin release cannot be used with VS Code.';
  } else if (setupStep === 'unpack') {
    summary = 'JMeter could not be unpacked.';
  }
  return { summary, excerpt: errorExcerpt(detail), detail, setupStep };
}

const versionIn = (file: string | null | undefined, pattern: RegExp): string => file?.match(pattern)?.[1] ?? '';

export const jmeterVersion = (runtime?: RuntimeStatus | null): string =>
  versionIn(runtime?.jmeterHome, /jmeter-(\d+(?:\.\d+)+)/i);

export const pluginVersion = (runtime?: RuntimeStatus | null): string =>
  versionIn(runtime?.daemonJar, /jmeter-agent-(\d+(?:\.\d+)+[\w.-]*)\.jar$/i);

export function setupPercent(setup?: SetupProgress): number | null {
  return setup?.totalBytes ? Math.min(100, Math.round(((setup.receivedBytes ?? 0) / setup.totalBytes) * 100)) : null;
}

export const SETUP_LABELS: Record<SetupStep, string> = {
  jmeter: 'Downloading JMeter',
  unpack: 'Unpacking JMeter',
  plugin: 'Downloading the plugin',
};

/** Status text shared by the header indicator and the VS Code status bar. */
export function daemonStatusText(state: DaemonState): string {
  switch (state.phase) {
    case 'checking':
    case 'starting':
      return 'Starting JMeter';
    case 'setup': {
      const percent = setupPercent(state.setup);
      return `${state.setup ? SETUP_LABELS[state.setup.step] : 'Setting up JMeter'}${percent === null ? '' : ` ${percent}%`}`;
    }
    case 'needsRuntime':
      return 'Setup needed';
    case 'failed':
      return state.failure?.setupStep ? 'JMeter setup failed' : 'JMeter could not start';
    case 'stopped':
      return 'JMeter stopped';
    case 'ready':
      return 'JMeter is running';
    default:
      return '';
  }
}
