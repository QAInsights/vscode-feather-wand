import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  findFeatherWandJarInDir,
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

  it('finds shaded Feather Wand jar while ignoring sources, javadoc, and original jars', () => {
    const dir = makeTempDir('fw-jars-');
    fs.writeFileSync(path.join(dir, 'jmeter-agent-4.0.10-sources.jar'), '');
    fs.writeFileSync(path.join(dir, 'jmeter-agent-4.0.10-javadoc.jar'), '');
    fs.writeFileSync(path.join(dir, 'original-jmeter-agent-4.0.10.jar'), '');
    expect(findFeatherWandJarInDir(dir)).toBeNull();

    const expected = path.join(dir, 'jmeter-agent-4.0.10.jar');
    fs.writeFileSync(expected, 'jar');
    expect(findFeatherWandJarInDir(dir)).toBe(expected);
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

  it('resolves daemon JAR precedence: setting > jmeter-ext', () => {
    const jmeterHome = makeFakeJMeter(makeTempDir('fw-jm-'));
    const extJar = path.join(jmeterHome, 'lib', 'ext', 'jmeter-agent-4.0.10.jar');
    fs.writeFileSync(extJar, 'ext');

    const settingDir = makeTempDir('fw-setjar-');
    const settingJar = path.join(settingDir, 'jmeter-agent-custom.jar');
    fs.writeFileSync(settingJar, 'custom');

    expect(resolveDaemonJar(jmeterHome, settingJar)).toEqual({
      path: path.resolve(settingJar),
      source: 'setting',
    });
    expect(resolveDaemonJar(jmeterHome, '')).toEqual({
      path: path.resolve(extJar),
      source: 'jmeter-ext',
    });
  });
});
