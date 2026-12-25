import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DAEMON_MAIN_CLASS_ENTRY, isDaemonCapableJar } from '../src/runtime/jarInspector';
import {
  findFeatherWandJarInDir,
  isOlderPlugin,
  isValidJMeterHome,
  resolveDaemonJar,
  resolveJMeterHome,
} from '../src/runtime/runtimeManager';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makeFakeJMeter(root: string): string {
  fs.mkdirSync(path.join(root, 'lib', 'ext'), { recursive: true });
  fs.mkdirSync(path.join(root, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(root, 'bin', 'jmeter.properties'), '# test\n', 'utf8');
  return root;
}

/** Builds a minimal valid stored ZIP/JAR archive containing the given entry names. */
function makeMinimalJar(filePath: string, entries: string[]): void {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const name of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(nameBuf.length, 26);

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuf);
    cdParts.push(cdHeader, nameBuf);
    offset += localHeader.length + nameBuf.length;
  }

  const cdBuffer = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);

  fs.writeFileSync(filePath, Buffer.concat([...localParts, cdBuffer, eocd]));
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('runtimeManager', () => {
  it('validates JMeter home directory structure', () => {
    const empty = makeTempDir('fw-empty-');
    expect(isValidJMeterHome(empty)).toBe(false);
    expect(isValidJMeterHome('')).toBe(false);

    const valid = makeFakeJMeter(makeTempDir('fw-jmeter-'));
    expect(isValidJMeterHome(valid)).toBe(true);
  });

  it('finds daemon-capable Feather Wand jar while ignoring sources, javadoc, original, and non-daemon jars', () => {
    const dir = makeTempDir('fw-jars-');
    makeMinimalJar(path.join(dir, 'jmeter-agent-4.0.10-sources.jar'), [DAEMON_MAIN_CLASS_ENTRY]);
    makeMinimalJar(path.join(dir, 'jmeter-agent-4.0.10-javadoc.jar'), [DAEMON_MAIN_CLASS_ENTRY]);
    makeMinimalJar(path.join(dir, 'original-jmeter-agent-4.0.10.jar'), [DAEMON_MAIN_CLASS_ENTRY]);
    makeMinimalJar(path.join(dir, 'jmeter-agent-4.0.10.jar'), ['META-INF/MANIFEST.MF']);
    expect(isDaemonCapableJar(path.join(dir, 'jmeter-agent-4.0.10.jar'))).toBe(false);
    expect(findFeatherWandJarInDir(dir)).toBeNull();

    const expected = path.join(dir, 'jmeter-agent-4.0.11.jar');
    makeMinimalJar(expected, ['META-INF/MANIFEST.MF', DAEMON_MAIN_CLASS_ENTRY]);
    expect(isDaemonCapableJar(expected)).toBe(true);
    expect(findFeatherWandJarInDir(dir)).toBe(expected);
  });

  it('compares plugin versions by number and skips custom builds', () => {
    expect(isOlderPlugin('4.1.0', '4.1.1')).toBe(true);
    expect(isOlderPlugin('/a/jmeter-agent-4.0.9.jar', '/9.9.9/jmeter-agent-4.0.10.jar')).toBe(true);
    expect(isOlderPlugin('4.1.1', '4.1.1')).toBe(false);
    expect(isOlderPlugin('5.0.0', '4.1.1')).toBe(false);
    expect(isOlderPlugin('unknown', '4.1.1')).toBe(false);
  });

  it('picks the highest version in a directory, and an updated copy over an older one in lib/ext', () => {
    const managed = makeTempDir('fw-managed-');
    const jmeterHome = makeFakeJMeter(makeTempDir('fw-jm-'));
    const inExt = path.join(jmeterHome, 'lib', 'ext', 'jmeter-agent-4.0.10.jar');
    makeMinimalJar(inExt, [DAEMON_MAIN_CLASS_ENTRY]);
    makeMinimalJar(path.join(managed, 'jmeter-agent-4.0.9.jar'), [DAEMON_MAIN_CLASS_ENTRY]);
    expect(resolveDaemonJar(jmeterHome, '', managed)).toEqual({ path: inExt, source: 'jmeter-ext' });

    const updated = path.join(managed, 'jmeter-agent-4.0.11.jar');
    makeMinimalJar(updated, [DAEMON_MAIN_CLASS_ENTRY]);
    expect(resolveDaemonJar(jmeterHome, '', managed)).toEqual({ path: updated, source: 'bootstrapped' });
  });

  it('resolves JMeter home precedence: setting > env', () => {
    const settingHome = makeFakeJMeter(makeTempDir('fw-setting-'));
    const envHome = makeFakeJMeter(makeTempDir('fw-env-'));

    expect(resolveJMeterHome(settingHome, { JMETER_HOME: envHome })).toEqual({
      path: path.resolve(settingHome),
      source: 'setting',
    });
    expect(resolveJMeterHome('', { JMETER_HOME: envHome })).toEqual({
      path: path.resolve(envHome),
      source: 'env',
    });
  });

  it('reports missing or detected/bootstrapped when neither setting nor env is valid', () => {
    const res = resolveJMeterHome('/does/not/exist', { JMETER_HOME: '/also/missing' });
    expect(['missing', 'bootstrapped', 'detected']).toContain(res.source);
  });

  it('resolves daemon JAR precedence: setting > jmeter-ext and flags incompatible JARs', () => {
    const jmeterHome = makeFakeJMeter(makeTempDir('fw-jm-'));
    const extJar = path.join(jmeterHome, 'lib', 'ext', 'jmeter-agent-4.0.10.jar');
    makeMinimalJar(extJar, [DAEMON_MAIN_CLASS_ENTRY]);

    const settingDir = makeTempDir('fw-setjar-');
    const settingJar = path.join(settingDir, 'jmeter-agent-custom.jar');
    makeMinimalJar(settingJar, [DAEMON_MAIN_CLASS_ENTRY]);

    const oldJar = path.join(settingDir, 'jmeter-agent-old.jar');
    makeMinimalJar(oldJar, ['META-INF/MANIFEST.MF']);

    expect(resolveDaemonJar(jmeterHome, settingJar)).toEqual({
      path: path.resolve(settingJar),
      source: 'setting',
    });
    expect(resolveDaemonJar(jmeterHome, '')).toEqual({
      path: path.resolve(extJar),
      source: 'jmeter-ext',
    });

    const emptyJm = makeFakeJMeter(makeTempDir('fw-jm-empty-'));
    const incompatible = resolveDaemonJar(emptyJm, oldJar);
    expect(incompatible.path).toBeNull();
    expect(incompatible.incompatiblePath).toBe(path.resolve(oldJar));
  });
});
