import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { RuntimeStatus } from '../daemon/types';
import { isDaemonCapableJar } from './jarInspector';
import { detectJava } from './javaDetector';

export const JMETER_VERSION = '5.6.3';
export const RUNTIME_ROOT = path.join(os.homedir(), '.jmeter-ai', 'runtime');
export const BOOTSTRAPPED_JMETER_HOME = path.join(RUNTIME_ROOT, `apache-jmeter-${JMETER_VERSION}`);
/** The oldest plugin with every daemon endpoint this extension uses. */
export const RECOMMENDED_PLUGIN_VERSION = '4.1.1';
export const BOOTSTRAPPED_JAR_DIR = path.join(RUNTIME_ROOT, 'feather-wand');

export interface RuntimePreferences {
  jmeterHome?: string;
  daemonJarPath?: string;
  javaPath?: string;
}

const pluginVersion = (text: string) => /(\d+)\.(\d+)\.(\d+)/.exec(text)?.slice(1).map(Number);

/** Compares the x.y.z parts of two versions or JAR paths. False when either has none, such as a custom build. */
export function isOlderPlugin(version: string, than: string): boolean {
  const left = pluginVersion(path.basename(version));
  const right = pluginVersion(path.basename(than));
  if (!left || !right) return false;
  const at = left.findIndex((part, i) => part !== right[i]);
  return at >= 0 && left[at] < right[at];
}

export function isValidJMeterHome(dir: string): boolean {
  if (!dir) {
    return false;
  }
  return (
    fs.existsSync(path.join(dir, 'lib')) &&
    fs.existsSync(path.join(dir, 'lib', 'ext')) &&
    fs.existsSync(path.join(dir, 'bin', 'jmeter.properties'))
  );
}

export function findFeatherWandJarInDir(dir: string): string | null {
  if (!dir || !fs.existsSync(dir)) {
    return null;
  }
  try {
    const matches = fs.readdirSync(dir)
      .filter((name) =>
        name.startsWith('jmeter-agent-') &&
        name.endsWith('.jar') &&
        !name.endsWith('-sources.jar') &&
        !name.endsWith('-javadoc.jar') &&
        !name.startsWith('original-'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .reverse();
    for (const name of matches) {
      const candidate = path.join(dir, name);
      if (isDaemonCapableJar(candidate)) {
        return candidate;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function findAnyFeatherWandJarInDir(dir: string): string | null {
  if (!dir || !fs.existsSync(dir)) {
    return null;
  }
  try {
    const matches = fs.readdirSync(dir)
      .filter((name) =>
        name.startsWith('jmeter-agent-') &&
        name.endsWith('.jar') &&
        !name.endsWith('-sources.jar') &&
        !name.endsWith('-javadoc.jar') &&
        !name.startsWith('original-'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .reverse();
    return matches.length > 0 ? path.join(dir, matches[0]) : null;
  } catch {
    return null;
  }
}

export function resolveJMeterHome(
  configured?: string,
  env: NodeJS.ProcessEnv = process.env,
): { path: string | null; source: RuntimeStatus['jmeterSource'] } {
  const candidates: Array<{ dir: string | undefined; source: RuntimeStatus['jmeterSource'] }> = [
    { dir: configured?.trim(), source: 'setting' },
    { dir: env.JMETER_HOME?.trim(), source: 'env' },
    { dir: BOOTSTRAPPED_JMETER_HOME, source: 'bootstrapped' },
    { dir: '/opt/homebrew/opt/jmeter/libexec', source: 'detected' },
    { dir: '/usr/local/opt/jmeter/libexec', source: 'detected' },
    { dir: path.join(os.homedir(), `apache-jmeter-${JMETER_VERSION}`), source: 'detected' },
  ];
  for (const candidate of candidates) {
    if (candidate.dir && isValidJMeterHome(candidate.dir)) {
      return { path: path.resolve(candidate.dir), source: candidate.source };
    }
  }
  return { path: null, source: 'missing' };
}

export function resolveDaemonJar(
  jmeterHome: string | null,
  configuredJar?: string,
  managedDir: string = BOOTSTRAPPED_JAR_DIR,
): { path: string | null; source: RuntimeStatus['jarSource']; incompatiblePath?: string } {
  let incompatiblePath: string | undefined;
  const trimmedConfigured = configuredJar?.trim();
  if (trimmedConfigured && fs.existsSync(trimmedConfigured)) {
    const resolved = path.resolve(trimmedConfigured);
    if (isDaemonCapableJar(resolved)) {
      return { path: resolved, source: 'setting' };
    }
    incompatiblePath = resolved;
  }
  const bootstrapped = findFeatherWandJarInDir(managedDir);
  if (jmeterHome) {
    const extDir = path.join(jmeterHome, 'lib', 'ext');
    const inExt = findFeatherWandJarInDir(extDir);
    if (inExt && !(bootstrapped && isOlderPlugin(inExt, bootstrapped))) {
      return { path: inExt, source: 'jmeter-ext' };
    }
    incompatiblePath ??= findAnyFeatherWandJarInDir(extDir) ?? undefined;
  }
  if (bootstrapped) {
    return { path: bootstrapped, source: 'bootstrapped' };
  }
  incompatiblePath ??= findAnyFeatherWandJarInDir(managedDir) ?? undefined;
  return { path: null, source: 'missing', incompatiblePath };
}

export async function inspectRuntime(prefs: RuntimePreferences): Promise<RuntimeStatus> {
  const java = await detectJava(prefs.javaPath);
  const jmeter = resolveJMeterHome(prefs.jmeterHome);
  const jar = resolveDaemonJar(jmeter.path, prefs.daemonJarPath);
  const issues: string[] = [];

  if (!java) {
    issues.push('Java 17+ was not found. Install JDK 17+ or set featherWand.javaPath.');
  } else if (java.majorVersion < 17) {
    issues.push(`Found Java ${java.majorVersion} at ${java.executable}, but Feather Wand requires Java 17+.`);
  }
  if (!jmeter.path) {
    issues.push('Apache JMeter 5.6.3+ was not found. Select an existing JMETER_HOME or bootstrap JMeter 5.6.3.');
  }
  if (!jar.path) {
    if (jar.incompatiblePath) {
      issues.push(
        `Found ${path.basename(jar.incompatiblePath)}, but it does not contain FeatherWandDaemonMain (headless daemon support). Install a daemon-capable Feather Wand JAR or set featherWand.daemonJarPath.`,
      );
    } else {
      issues.push('Feather Wand JAR (jmeter-agent-*.jar) was not found. Download it via Bootstrap or set featherWand.daemonJarPath.');
    }
  }

  return {
    ready: issues.length === 0,
    javaPath: java?.executable ?? null,
    javaVersion: java?.majorVersion ?? null,
    javaSource: java?.source ?? 'missing',
    jmeterHome: jmeter.path,
    jmeterSource: jmeter.source,
    daemonJar: jar.path,
    jarSource: jar.source,
    issues,
  };
}
