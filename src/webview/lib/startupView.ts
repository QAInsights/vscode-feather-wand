import {
  DAEMON_START_TIMEOUT_MS,
  daemonStatusText,
  errorExcerpt,
  jmeterVersion,
  pluginVersion,
  setupPercent,
  type DaemonState,
} from '../../daemon/daemonState';
import type { RuntimeStatus } from '../../daemon/types';

export type ConnectionStep = 'daemon' | 'plan' | 'data' | 'connected' | 'failed';

export interface Connection {
  step: ConnectionStep;
  /** The last step reached before a failure. */
  failedAt?: 'plan' | 'data';
  error?: string;
}

export type StepStatus = 'done' | 'now' | 'todo' | 'failed';
export type StartupAction =
  | 'retry'
  | 'restart'
  | 'install'
  | 'cancel'
  | 'chooseJava'
  | 'chooseJMeter'
  | 'log'
  | 'copy';

export interface StartupStep {
  label: string;
  status: StepStatus;
  note?: string;
  hint?: string;
  percent?: number | null;
}

export interface StartupView {
  title: string;
  description: string;
  showElapsed: boolean;
  steps: StartupStep[];
  error?: string;
  actions: { id: StartupAction; label: string; isPrimary?: boolean }[];
}

export const SLOW_START_MS = 10_000;
const TIMEOUT_NOTE = `Stops trying at ${DAEMON_START_TIMEOUT_MS / 1000}s`;
const EARLY_MESSAGE = 'You can write your first message now. It sends when JMeter is ready.';

const joinVersion = (name: string, version: string) => (version ? `${name} ${version}` : name);
const megabytes = (bytes: number) => Math.round(bytes / 1_000_000);

export const isJavaSupported = (runtime?: RuntimeStatus | null): boolean => (runtime?.javaVersion ?? 0) >= 17;

export type ConnectionStatus = 'ready' | 'starting' | 'blocked';

/** `starting`: messages wait until JMeter is ready. `blocked`: the user has to act first. */
export function connectionStatus(daemon: DaemonState, connection: Connection): ConnectionStatus {
  if (['needsRuntime', 'failed', 'stopped'].includes(daemon.phase) || connection.step === 'failed') return 'blocked';
  return daemon.phase === 'ready' && connection.step === 'connected' ? 'ready' : 'starting';
}

export interface Indicator {
  kind: 'ok' | 'busy' | 'attention';
  label: string;
  title: string;
}

/** Describes JMeter itself; a plan that fails to open does not turn it red. */
export function daemonIndicator(daemon: DaemonState): Indicator {
  const title = daemonStatusText(daemon);
  switch (daemon.phase) {
    case 'ready':
      return { kind: 'ok', label: 'JMeter ready', title };
    case 'setup':
      return { kind: 'busy', label: 'Setting up', title };
    case 'needsRuntime':
    case 'failed':
    case 'stopped':
      return { kind: 'attention', label: 'Needs attention', title };
    default:
      return { kind: 'busy', label: 'Starting', title: title || 'Starting JMeter' };
  }
}

function runtimeNote(runtime?: RuntimeStatus): string {
  if (!runtime) return '';
  return [
    `Java ${runtime.javaVersion}`,
    joinVersion('JMeter', jmeterVersion(runtime)),
    joinVersion('plugin', pluginVersion(runtime)),
  ].join(' · ');
}

function missingRuntimeView(runtime: RuntimeStatus | undefined): StartupView {
  const javaOk = isJavaSupported(runtime);
  const hasJMeter = Boolean(runtime?.jmeterHome);
  const hasPlugin = Boolean(runtime?.daemonJar);
  const steps: StartupStep[] = [
    {
      label: 'Check Java',
      status: javaOk ? 'done' : 'failed',
      note: runtime?.javaVersion ? `${javaOk ? '' : 'Found '}Java ${runtime.javaVersion}` : 'Not found',
      hint: javaOk ? undefined : (runtime?.javaPath ?? undefined),
    },
    {
      label: 'Check JMeter',
      status: hasJMeter ? 'done' : 'failed',
      note: hasJMeter ? jmeterVersion(runtime) || 'Found' : 'Not found',
    },
    {
      label: 'Check the Feather Wand plugin',
      status: hasPlugin ? 'done' : 'failed',
      note: hasPlugin ? pluginVersion(runtime) || 'Found' : 'Not found',
    },
  ];
  if (!javaOk) {
    return {
      title: 'Java 17 or newer is needed',
      description: 'Install Java 17 or newer, or choose one already on this computer.',
      showElapsed: false,
      steps,
      actions: [
        { id: 'retry', label: 'Check again', isPrimary: true },
        { id: 'chooseJava', label: 'Choose Java…' },
      ],
    };
  }
  return {
    title: hasJMeter ? 'The Feather Wand plugin is not installed' : 'JMeter is not installed',
    description: hasJMeter
      ? 'Download the plugin for VS Code to use. Your JMeter folder is not changed.'
      : `Download JMeter${hasPlugin ? '' : ' and the Feather Wand plugin'}, or choose a JMeter folder you already have.`,
    showElapsed: false,
    steps,
    actions: [
      { id: 'install', label: hasJMeter ? 'Download the plugin' : 'Download JMeter 5.6.3 (87 MB)', isPrimary: true },
      { id: 'chooseJMeter', label: 'Choose JMeter folder…' },
      { id: 'retry', label: 'Check again' },
    ],
  };
}

function setupSteps(daemon: DaemonState, fileName: string): StartupStep[] {
  const { runtime, setup, failure } = daemon;
  const order = [
    ...(runtime?.jmeterHome ? [] : (['jmeter', 'unpack'] as const)),
    ...(runtime?.daemonJar ? [] : (['plugin'] as const)),
  ];
  const labels = {
    jmeter: 'Download JMeter 5.6.3',
    unpack: 'Verify and unpack JMeter',
    plugin: 'Download the Feather Wand plugin',
  };
  const current = failure?.setupStep ?? setup?.step ?? order[0];
  const at = order.findIndex((step) => step === current);
  return [
    { label: 'Check Java', status: 'done', note: runtime?.javaVersion ? `Java ${runtime.javaVersion}` : undefined },
    ...order.map((step, index): StartupStep => {
      if (index < at) return { label: labels[step], status: 'done' };
      if (index > at) return { label: labels[step], status: 'todo' };
      if (failure) return { label: labels[step], status: 'failed' };
      const total = setup?.totalBytes;
      return {
        label: labels[step],
        status: 'now',
        note: total ? `${megabytes(setup.receivedBytes ?? 0)} of ${megabytes(total)} MB` : undefined,
        percent: setupPercent(setup),
      };
    }),
    { label: `Start JMeter and open ${fileName}`, status: 'todo' },
  ];
}

function startSteps(
  daemon: DaemonState,
  connection: Connection,
  fileName: string,
  isSlow: boolean,
): StartupStep[] {
  const labels = ['Check Java, JMeter and the plugin', 'Start the JMeter engine', `Open ${fileName}`, 'Load chats and models'];
  const isFailed = daemon.phase === 'failed' || connection.step === 'failed';
  let current = 1;
  if (daemon.phase === 'checking' || daemon.phase === 'idle') current = 0;
  else if (daemon.phase === 'ready') current = (connection.failedAt ?? connection.step) === 'data' ? 3 : 2;
  return labels.map((label, index) => {
    const status: StepStatus = index < current ? 'done' : index > current ? 'todo' : isFailed ? 'failed' : 'now';
    const step: StartupStep = { label, status };
    if (index === 0 && status === 'done') step.note = runtimeNote(daemon.runtime);
    if (index === 1 && status === 'failed' && daemon.elapsedMs !== undefined) {
      step.note = `Stopped after ${Math.max(1, Math.round(daemon.elapsedMs / 1000))}s`;
    }
    if (index === 1 && status === 'now' && isSlow) {
      step.note = TIMEOUT_NOTE;
      step.hint = 'This usually takes a few seconds. The log shows what JMeter is doing.';
    }
    return step;
  });
}

export function startupView(
  daemon: DaemonState,
  connection: Connection,
  fileName: string,
  elapsedMs: number,
): StartupView {
  if (daemon.phase === 'needsRuntime') return missingRuntimeView(daemon.runtime);
  if (daemon.phase === 'setup') {
    return {
      title: 'Setting up JMeter',
      description: 'One-time setup. The files are saved in ~/.jmeter-ai/runtime and reused after this.',
      showElapsed: false,
      steps: setupSteps(daemon, fileName),
      actions: [
        { id: 'cancel', label: 'Cancel' },
        { id: 'log', label: 'View log' },
      ],
    };
  }
  if (daemon.phase === 'failed') {
    const isSetup = Boolean(daemon.failure?.setupStep);
    return {
      title: daemonStatusText(daemon),
      description: `${daemon.failure?.summary ?? ''} Your test plan is not affected.`.trim(),
      showElapsed: false,
      steps: isSetup ? setupSteps(daemon, fileName) : startSteps(daemon, connection, fileName, false),
      error: daemon.failure?.excerpt,
      actions: [
        { id: isSetup ? 'install' : 'restart', label: 'Try again', isPrimary: true },
        { id: 'chooseJMeter', label: 'Choose JMeter folder…' },
        { id: 'log', label: 'View log' },
        { id: 'copy', label: 'Copy details' },
      ],
    };
  }
  if (connection.step === 'failed') {
    const isPlan = connection.failedAt !== 'data';
    return {
      title: isPlan ? `Could not open ${fileName}` : 'Could not load chats and models',
      description: isPlan ? 'JMeter is running, but it could not load this test plan.' : 'JMeter is running, but it did not send everything Feather Wand needs.',
      showElapsed: false,
      steps: startSteps(daemon, connection, fileName, false),
      error: errorExcerpt(connection.error ?? ''),
      actions: [
        { id: 'retry', label: 'Try again', isPrimary: true },
        { id: 'log', label: 'View log' },
        { id: 'copy', label: 'Copy details' },
      ],
    };
  }
  const isSlow = daemon.phase === 'starting' && elapsedMs >= SLOW_START_MS;
  return {
    title: isSlow ? 'Still starting JMeter' : 'Starting JMeter',
    description: EARLY_MESSAGE,
    showElapsed: true,
    steps: startSteps(daemon, connection, fileName, isSlow),
    actions: [{ id: 'log', label: 'View log' }, ...(isSlow ? [{ id: 'restart' as const, label: 'Restart' }] : [])],
  };
}

