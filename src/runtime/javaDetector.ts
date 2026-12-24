import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface JavaInfo {
  executable: string;
  majorVersion: number;
  rawVersion: string;
  source: 'setting' | 'java_home' | 'path' | 'detected';
}

/** Parses major JVM version from `java -version` stderr/stdout (e.g. 17, 21, 8). */
export function parseJavaMajorVersion(output: string): number | null {
  const match = output.match(/version\s+"(\d+)(?:\.(\d+))?/i);
  if (!match) {
    return null;
  }
  const first = Number.parseInt(match[1], 10);
  if (first === 1 && match[2]) {
    return Number.parseInt(match[2], 10);
  }
  return Number.isNaN(first) ? null : first;
}

function candidateExecutables(configured?: string): Array<{ exe: string; source: JavaInfo['source'] }> {
  const binName = process.platform === 'win32' ? 'java.exe' : 'java';
  const list: Array<{ exe: string; source: JavaInfo['source'] }> = [];
  if (configured && configured.trim().length > 0) {
    const trimmed = configured.trim();
    const resolved = fs.existsSync(trimmed) && fs.statSync(trimmed).isDirectory()
      ? path.join(trimmed, 'bin', binName)
      : trimmed;
    list.push({ exe: resolved, source: 'setting' });
  }
  if (process.env.JAVA_HOME) {
    list.push({ exe: path.join(process.env.JAVA_HOME, 'bin', binName), source: 'java_home' });
  }
  list.push({ exe: binName, source: 'path' });

  const commonRoots = process.platform === 'darwin'
    ? ['/Library/Java/JavaVirtualMachines', '/opt/homebrew/opt/openjdk/bin', '/opt/homebrew/opt/openjdk@21/bin', '/opt/homebrew/opt/openjdk@17/bin']
    : process.platform === 'win32'
      ? ['C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java']
      : ['/usr/lib/jvm'];

  for (const root of commonRoots) {
    if (!fs.existsSync(root)) {
      continue;
    }
    const directExe = path.join(root, binName);
    if (fs.existsSync(directExe)) {
      list.push({ exe: directExe, source: 'detected' });
      continue;
    }
    try {
      for (const entry of fs.readdirSync(root)) {
        const sub = process.platform === 'darwin'
          ? path.join(root, entry, 'Contents', 'Home', 'bin', binName)
          : path.join(root, entry, 'bin', binName);
        if (fs.existsSync(sub)) {
          list.push({ exe: sub, source: 'detected' });
        }
      }
    } catch {
      // ignore unreadable JVM directories
    }
  }
  return list;
}

/** Resolves a bare `java` found on PATH to its absolute binary path for display. */
async function resolvePathExecutable(exe: string): Promise<string> {
  const tool = process.platform === 'win32' ? 'where' : 'which';
  try {
    const { stdout } = await execFileAsync(tool, [exe], { timeout: 5000 });
    const first = stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    return first ?? exe;
  } catch {
    return exe;
  }
}

/**
 * Resolves a bare `java` found on PATH to its absolute binary, but only adopts
 * the resolved path when that exact file runs Java 17+ itself. Otherwise the
 * launcher command that already passed the version check is kept.
 */
async function resolveVerifiedPathExecutable(exe: string): Promise<string> {
  const resolved = await resolvePathExecutable(exe);
  if (resolved === exe) {
    return exe;
  }
  try {
    const { stderr, stdout } = await execFileAsync(resolved, ['-version'], { timeout: 5000 });
    const major = parseJavaMajorVersion(`${stderr}
${stdout}`);
    return major !== null && major >= 17 ? resolved : exe;
  } catch {
    return exe;
  }
}

/** Finds a Java 17+ executable, checking configured path, JAVA_HOME, PATH, and standard JVM dirs. */
export async function detectJava(configuredPath?: string): Promise<JavaInfo | null> {
  const candidates = candidateExecutables(configuredPath);
  let fallback: JavaInfo | null = null;
  for (const candidate of candidates) {
    try {
      const { stderr, stdout } = await execFileAsync(candidate.exe, ['-version'], { timeout: 5000 });
      const combined = `${stderr}\n${stdout}`;
      const major = parseJavaMajorVersion(combined);
      if (major !== null) {
        const info: JavaInfo = {
          executable: candidate.exe,
          majorVersion: major,
          rawVersion: combined.split(/\r?\n/)[0]?.trim() ?? '',
          source: candidate.source,
        };
        if (major >= 17) {
          if (candidate.source === 'path') {
            info.executable = await resolveVerifiedPathExecutable(candidate.exe);
          }
          return info;
        }
        if (!fallback) {
          fallback = info;
        }
      }
    } catch {
      // candidate not runnable; try next
    }
  }
  return fallback;
}
