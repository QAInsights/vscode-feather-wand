import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DaemonClient } from '../src/daemon/daemonClient';
import { DaemonProcess } from '../src/daemon/daemonProcess';
import type { RuntimeStatus } from '../src/daemon/types';
import { detectJava } from '../src/runtime/javaDetector';
import { findFeatherWandJarInDir, isValidJMeterHome } from '../src/runtime/runtimeManager';

const JMETER_HOME = process.env.JMETER_HOME || '/tmp/apache-jmeter-5.6.3';
const JMETER_AI_ROOT = path.resolve(process.cwd(), '..', 'jmeter-ai');
const TARGET_DIR = path.join(JMETER_AI_ROOT, 'target');
const SAMPLE_PLAN = path.join(JMETER_AI_ROOT, 'examples', 'preflight', 'checkout.jmx');

const daemonJar = findFeatherWandJarInDir(TARGET_DIR);
const hasEnv = Boolean(daemonJar && isValidJMeterHome(JMETER_HOME) && fs.existsSync(SAMPLE_PLAN));

describe.skipIf(!hasEnv)('FeatherWandDaemonMain live integration', () => {
  const proc = new DaemonProcess();
  const logs: string[] = [];

  afterAll(async () => {
    await proc.stop();
  });

  it('spawns daemon, redacts token in logs, serves REST & MCP endpoints, and shuts down cleanly', async () => {
    const java = await detectJava();
    expect(java).not.toBeNull();
    expect(java!.majorVersion).toBeGreaterThanOrEqual(17);

    const runtime: RuntimeStatus = {
      ready: true,
      javaPath: java!.executable,
      javaVersion: java!.majorVersion,
      javaSource: java!.source,
      jmeterHome: JMETER_HOME,
      jmeterSource: 'env',
      daemonJar: daemonJar!,
      jarSource: 'setting',
      issues: [],
    };

    const handshake = await proc.start({
      runtime,
      initialPlan: SAMPLE_PLAN,
      onLog: (line) => logs.push(line),
    });

    expect(handshake.ready).toBe(true);
    expect(handshake.port).toBeGreaterThan(0);
    expect(handshake.token.length).toBeGreaterThan(10);
    expect(logs.some((l) => l.includes(handshake.token))).toBe(false);
    expect(logs.some((l) => l.includes('[REDACTED]'))).toBe(true);

    const client = new DaemonClient(handshake);

    const health = await client.health();
    expect(health.ok).toBe(true);

    const plan = await client.getPlan();
    expect(plan.planName).toBe('checkout.jmx');
    expect(plan.root.children.length).toBeGreaterThan(0);

    const firstId = plan.root.children[0].id;
    const details = await client.getElement(firstId);
    expect(details.id).toBe(firstId);

    const replies = await client.getQuickReplies();
    expect(replies.replies.length).toBeGreaterThanOrEqual(5);

    const models = await client.listModels(false);
    expect(models.models.length).toBeGreaterThan(0);

    const providers = await client.listProviders();
    expect(providers.providers.length).toBeGreaterThan(0);

    const toolsList = await client.mcpCall('tools/list', {}, 1);
    const tools = (toolsList.result as { tools?: Array<{ name: string }> })?.tools ?? [];
    expect(tools.length).toBeGreaterThanOrEqual(15);

    const treeCall = await client.mcpCall('tools/call', { name: 'get_tree_state', arguments: {} }, 2);
    expect(treeCall.error).toBeUndefined();
    expect(treeCall.result).toBeDefined();

    await proc.stop();
    expect(proc.isRunning).toBe(false);
  }, 60000);
});
