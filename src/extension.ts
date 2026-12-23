import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { DaemonClient } from './daemon/daemonClient';
import { DaemonProcess } from './daemon/daemonProcess';
import type { RuntimeStatus } from './daemon/types';
import { GROOVY_SCHEME, GroovyScriptProvider } from './editors/groovyScriptProvider';
import { JmxAgentViewProvider } from './editors/jmxAgentViewProvider';
import { buildMcpConfigs, registerMcpProvider } from './mcp/mcpProvider';
import { bootstrapFeatherWandJar, bootstrapJMeter } from './runtime/bootstrapper';
import { inspectRuntime } from './runtime/runtimeManager';
import { FeatherWandSidebarProvider } from './views/sidebarProvider';

const EMPTY_JMX_TEMPLATE = `<?xml version="1.0" encoding="UTF-8"?>
<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">
  <hashTree>
    <TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="Test Plan" enabled="true">
      <boolProp name="TestPlan.functional_mode">false</boolProp>
      <boolProp name="TestPlan.tearDown_on_shutdown">true</boolProp>
      <boolProp name="TestPlan.serialize_threadgroups">false</boolProp>
      <elementProp name="TestPlan.user_defined_variables" elementType="Arguments" guiclass="ArgumentsPanel" testclass="Arguments" testname="User Defined Variables" enabled="true">
        <collectionProp name="Arguments.arguments"/>
      </elementProp>
    </TestPlan>
    <hashTree/>
  </hashTree>
</jmeterTestPlan>
`;

export function activate(context: vscode.ExtensionContext) {
  const output = vscode.window.createOutputChannel('Feather Wand');
  const daemonProcess = new DaemonProcess();
  let daemonClient: DaemonClient | undefined;
  let daemonStartPromise: Promise<DaemonClient> | undefined;

  const sidebar = new FeatherWandSidebarProvider();
  const sidebarView = vscode.window.createTreeView('featherWand.sidebar', { treeDataProvider: sidebar });
  context.subscriptions.push(output, sidebarView);

  const getPrefs = () => {
    const cfg = vscode.workspace.getConfiguration('featherWand');
    return {
      jmeterHome: cfg.get<string>('jmeterHome', ''),
      daemonJarPath: cfg.get<string>('daemonJarPath', ''),
      javaPath: cfg.get<string>('javaPath', ''),
    };
  };

  const getRuntimeStatus = async (): Promise<RuntimeStatus> => {
    const status = await inspectRuntime(getPrefs());
    sidebar.update(status, daemonProcess.handshake?.mcpUrl ?? null);
    return status;
  };

  const bootstrapAll = async (onProgress?: (msg: string, pct?: number) => void): Promise<RuntimeStatus> => {
    const cfg = vscode.workspace.getConfiguration('featherWand');
    const releaseRepo = cfg.get<string>('releaseRepo', 'QAInsights/jmeter-ai');
    const status = await getRuntimeStatus();

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Feather Wand: Bootstrapping JMeter runtime',
        cancellable: true,
      },
      async (progress, token) => {
        const controller = new AbortController();
        token.onCancellationRequested(() => controller.abort());
        let lastPct = 0;
        const report = (message: string, pct?: number) => {
          const increment = pct !== undefined ? Math.max(0, pct - lastPct) : 0;
          if (pct !== undefined) {
            lastPct = Math.max(lastPct, pct);
          }
          progress.report({ message, increment });
          onProgress?.(message, pct);
          output.appendLine(`[bootstrap] ${message}`);
        };
        if (!status.jmeterHome) {
          await bootstrapJMeter(report, controller.signal);
        }
        if (!status.daemonJar) {
          await bootstrapFeatherWandJar(releaseRepo, report, controller.signal);
        }
      },
    );
    return getRuntimeStatus();
  };

  const selectJMeterHome = async (): Promise<RuntimeStatus> => {
    const picked = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: 'Select Apache JMeter Directory (JMETER_HOME)',
    });
    if (picked && picked[0]) {
      await vscode.workspace.getConfiguration('featherWand').update(
        'jmeterHome',
        picked[0].fsPath,
        vscode.ConfigurationTarget.Global,
      );
      await daemonProcess.stop();
      daemonClient = undefined;
    }
    return getRuntimeStatus();
  };

  const selectDaemonJar = async (): Promise<RuntimeStatus> => {
    const picked = await vscode.window.showOpenDialog({
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      openLabel: 'Select jmeter-agent-*.jar',
      filters: { 'JAR Archive': ['jar'] },
    });
    if (picked && picked[0]) {
      await vscode.workspace.getConfiguration('featherWand').update(
        'daemonJarPath',
        picked[0].fsPath,
        vscode.ConfigurationTarget.Global,
      );
      await daemonProcess.stop();
      daemonClient = undefined;
    }
    return getRuntimeStatus();
  };

  const mcpProvider = registerMcpProvider(context, () => daemonProcess.handshake);

  const ensureDaemon = async (planPath?: string): Promise<DaemonClient> => {
    if (daemonClient && daemonProcess.isRunning) {
      return daemonClient;
    }
    if (daemonStartPromise) {
      return daemonStartPromise;
    }
    daemonStartPromise = (async () => {
      let runtime = await getRuntimeStatus();
      if (!runtime.ready) {
        const auto = vscode.workspace.getConfiguration('featherWand').get<boolean>('autoBootstrap', false);
        if (auto && runtime.javaVersion !== null && runtime.javaVersion >= 17) {
          runtime = await bootstrapAll();
        }
      }
      if (!runtime.ready) {
        throw new Error(runtime.issues.join(' '));
      }
      const handshake = await daemonProcess.start({
        runtime,
        initialPlan: planPath,
        onLog: (line) => output.appendLine(line),
        onExit: (code, signal) => {
          output.appendLine(`[daemon] exited (code=${code}, signal=${signal})`);
          daemonClient = undefined;
          sidebar.update(runtime, null);
          mcpProvider.notifyChanged();
        },
      });
      daemonClient = new DaemonClient(handshake);
      sidebar.update(runtime, handshake.mcpUrl);
      mcpProvider.notifyChanged();
      output.appendLine(`[daemon] ready at ${handshake.url} (MCP: ${handshake.mcpUrl})`);
      return daemonClient;
    })().finally(() => {
      daemonStartPromise = undefined;
    });
    return daemonStartPromise;
  };

  const copyMcpConfig = async () => {
    const client = await ensureDaemon().catch((err) => {
      vscode.window.showErrorMessage(`Feather Wand daemon could not start: ${err.message}`);
      return undefined;
    });
    const handshake = daemonProcess.handshake;
    if (!client || !handshake) {
      return;
    }
    const configs = buildMcpConfigs(handshake);
    const choice = await vscode.window.showQuickPick(
      [
        { label: 'VS Code (.vscode/mcp.json)', value: configs.vscodeConfig },
        { label: 'Cursor (.cursor/mcp.json)', value: configs.cursorConfig },
        { label: 'Claude Code CLI command', value: configs.claudeCodeCmd },
      ],
      { placeHolder: 'Select MCP client configuration to copy' },
    );
    if (choice) {
      await vscode.env.clipboard.writeText(choice.value);
      vscode.window.showInformationMessage(`Copied ${choice.label} to clipboard.`);
    }
  };

  const editorProvider = new JmxAgentViewProvider(context, {
    getRuntimeStatus,
    ensureDaemon,
    getDaemonClient: () => daemonClient,
    bootstrapAll,
    selectJMeterHome,
    selectDaemonJar,
    copyMcpConfig,
  });

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(JmxAgentViewProvider.viewType, editorProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.workspace.registerFileSystemProvider(GROOVY_SCHEME, new GroovyScriptProvider(() => daemonClient), {
      isCaseSensitive: true,
    }),
    mcpProvider,
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('featherWand.openAgentView', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!target) {
        vscode.window.showInformationMessage('Select a .jmx file to open in Feather Wand Agent View.');
        return;
      }
      await vscode.commands.executeCommand('vscode.openWith', target, JmxAgentViewProvider.viewType);
    }),
    vscode.commands.registerCommand('featherWand.openRawXml', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!target) {
        return;
      }
      await vscode.commands.executeCommand('vscode.openWith', target, 'default');
    }),
    vscode.commands.registerCommand('featherWand.newTestPlan', async () => {
      const defaultDir = vscode.workspace.workspaceFolders?.[0]?.uri;
      const target = await vscode.window.showSaveDialog({
        defaultUri: defaultDir ? vscode.Uri.joinPath(defaultDir, 'test-plan.jmx') : undefined,
        filters: { 'JMeter Test Plan': ['jmx'] },
      });
      if (!target) {
        return;
      }
      await fs.promises.writeFile(target.fsPath, EMPTY_JMX_TEMPLATE, 'utf8');
      sidebar.refresh();
      await vscode.commands.executeCommand('vscode.openWith', target, JmxAgentViewProvider.viewType);
    }),
    vscode.commands.registerCommand('featherWand.runSmokeTest', async () => {
      try {
        const client = await ensureDaemon();
        const res = await client.runSmoke(1, 1, 60);
        vscode.window.showInformationMessage(
          `Feather Wand Smoke Test: ${res.passed}/${res.totalSamples} passed (${res.elapsedMs} ms)`,
        );
      } catch (err) {
        vscode.window.showErrorMessage(`Smoke test failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }),
    vscode.commands.registerCommand('featherWand.configureRuntime', async () => {
      const status = await getRuntimeStatus();
      const action = await vscode.window.showQuickPick(
        [
          {
            label: '$(cloud-download) Bootstrap Apache JMeter 5.6.3 & Feather Wand JAR',
            description: status.ready ? 'Already ready' : 'Download & SHA-512 verify into ~/.jmeter-ai/runtime',
            id: 'bootstrap',
          },
          {
            label: '$(folder) Select existing JMETER_HOME directory',
            description: status.jmeterHome ?? 'Not set',
            id: 'jmeterHome',
          },
          {
            label: '$(file-binary) Select custom jmeter-agent-*.jar',
            description: status.daemonJar ? path.basename(status.daemonJar) : 'Not set',
            id: 'jar',
          },
        ],
        { placeHolder: status.ready ? 'JMeter runtime is ready' : status.issues[0] },
      );
      if (!action) {
        return;
      }
      if (action.id === 'bootstrap') {
        await bootstrapAll();
      } else if (action.id === 'jmeterHome') {
        await selectJMeterHome();
      } else if (action.id === 'jar') {
        await selectDaemonJar();
      }
    }),
    vscode.commands.registerCommand('featherWand.connectProvider', () => {
      editorProvider.broadcast({ type: 'openProviderSetup' });
    }),
    vscode.commands.registerCommand('featherWand.copyMcpConfig', copyMcpConfig),
  );

  // Refresh sidebar when workspace `.jmx` files change
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.jmx');
  watcher.onDidCreate(() => sidebar.refresh());
  watcher.onDidDelete(() => sidebar.refresh());
  context.subscriptions.push(watcher);

  // Check runtime asynchronously on activation without blocking VS Code startup
  void getRuntimeStatus();

  context.subscriptions.push({
    dispose: () => {
      void daemonProcess.stop();
    },
  });
}

export function deactivate() {
  // handled by context.subscriptions disposables
}
