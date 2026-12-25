import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { DaemonClient } from './daemon/daemonClient';
import { DaemonProcess } from './daemon/daemonProcess';
import {
  daemonStatusText,
  describeSetupFailure,
  describeStartFailure,
  type DaemonState,
  type SetupProgress,
} from './daemon/daemonState';
import type { DaemonHandshake, RuntimeStatus } from './daemon/types';
import { GROOVY_SCHEME, GroovyScriptProvider } from './editors/groovyScriptProvider';
import { JmxAgentViewProvider } from './editors/jmxAgentViewProvider';
import { JmxFixer } from './editors/jmxFixer';
import { buildMcpConfigs, registerMcpProvider } from './mcp/mcpProvider';
import { bootstrapFeatherWandJar, bootstrapJMeter, type ProgressCallback } from './runtime/bootstrapper';
import { inspectRuntime, isOlderPlugin, RECOMMENDED_PLUGIN_VERSION } from './runtime/runtimeManager';
import { normalizeJmxFilename, suggestDefaultJmxName } from './utils/newTestPlan';
import { FeatherWandSidebarProvider } from './views/sidebarProvider';

const STATUS_BAR_HINT = 'Open active .jmx in Feather Wand Agent View, or create a new JMeter Test Plan';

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

/**
 * Reads only user/global configuration values so untrusted workspace
 * `.vscode/settings.json` files cannot redirect executable/runtime paths.
 */
function getGlobalString(cfg: vscode.WorkspaceConfiguration, key: string, fallback = ''): string {
  const inspected = cfg.inspect<string>(key);
  return (inspected?.globalValue ?? inspected?.defaultValue ?? fallback).trim();
}

function resolveActiveJmxTarget(): { fsPath: string; document?: vscode.TextDocument } | null {
  const activeDoc = vscode.window.activeTextEditor?.document;
  if (activeDoc && activeDoc.uri.scheme === 'file' && activeDoc.uri.fsPath.toLowerCase().endsWith('.jmx')) {
    return { fsPath: activeDoc.uri.fsPath, document: activeDoc };
  }
  const activeTab = vscode.window.tabGroups.activeTabGroup?.activeTab;
  const input = activeTab?.input;
  if (
    (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText) &&
    input.uri.scheme === 'file' &&
    input.uri.fsPath.toLowerCase().endsWith('.jmx')
  ) {
    const resolvedPath = path.resolve(input.uri.fsPath);
    const openDoc = vscode.workspace.textDocuments.find(
      (d) => d.uri.scheme === 'file' && path.resolve(d.uri.fsPath) === resolvedPath,
    );
    return { fsPath: input.uri.fsPath, document: openDoc };
  }
  return null;
}

export function activate(context: vscode.ExtensionContext) {
  const output = vscode.window.createOutputChannel('Feather Wand');
  const daemonProcess = new DaemonProcess();
  let daemonClient: DaemonClient | undefined;
  let daemonStartPromise: Promise<DaemonClient> | undefined;
  let startGeneration = 0;
  let editorProvider: JmxAgentViewProvider | undefined;
  let isUpdateOffered = false;

  const sidebar = new FeatherWandSidebarProvider(context.extensionUri);
  const sidebarView = vscode.window.createTreeView('featherWand.sidebar', { treeDataProvider: sidebar });
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.text = 'Feather Wand';
  statusBarItem.tooltip = STATUS_BAR_HINT;
  statusBarItem.command = 'featherWand.openOrNewTestPlan';
  statusBarItem.show();
  context.subscriptions.push(output, sidebarView, statusBarItem);

  const getPrefs = () => {
    const cfg = vscode.workspace.getConfiguration('featherWand');
    return {
      jmeterHome: getGlobalString(cfg, 'jmeterHome', ''),
      daemonJarPath: getGlobalString(cfg, 'daemonJarPath', ''),
      javaPath: getGlobalString(cfg, 'javaPath', ''),
    };
  };

  const getRuntimeStatus = async (): Promise<RuntimeStatus> => {
    const status = await inspectRuntime(getPrefs());
    sidebar.update(status, daemonProcess.handshake?.mcpUrl ?? null);
    return status;
  };

  const setDaemonState = (state: DaemonState) => {
    editorProvider?.setDaemonState(state);
    const text = daemonStatusText(state);
    const needsAttention = ['needsRuntime', 'failed', 'stopped'].includes(state.phase);
    const isWorking = ['checking', 'setup', 'starting'].includes(state.phase);
    const icon = needsAttention ? '$(error) ' : isWorking ? '$(loading~spin) ' : state.phase === 'ready' ? '$(pass-filled) ' : '';
    statusBarItem.text = `${icon}Feather Wand${needsAttention || isWorking ? `: ${text}` : ''}`;
    statusBarItem.backgroundColor = needsAttention ? new vscode.ThemeColor('statusBarItem.errorBackground') : undefined;
    statusBarItem.tooltip = [text && `${text}.`, STATUS_BAR_HINT].filter(Boolean).join(' ');
  };

  let setupPromise: Promise<RuntimeStatus> | undefined;
  let setupController: AbortController | undefined;
  let isSetupDeclined = false;

  /** Downloads whatever is missing. A cancelled setup resolves to a runtime that is not ready. */
  const bootstrapAll = (): Promise<RuntimeStatus> => {
    setupPromise ??= runSetup().finally(() => {
      setupPromise = undefined;
      setupController = undefined;
    });
    return setupPromise;
  };

  const runSetup = async (): Promise<RuntimeStatus> => {
    const cfg = vscode.workspace.getConfiguration('featherWand');
    const releaseRepo = getGlobalString(cfg, 'releaseRepo', 'QAInsights/jmeter-ai') || 'QAInsights/jmeter-ai';
    const controller = new AbortController();
    setupController = controller;
    const runtime = await getRuntimeStatus();
    let setup: SetupProgress | undefined;

    const download = async (onReport?: (message: string, percent?: number) => void) => {
      const report: ProgressCallback = (message, percent, step) => {
        if (step) {
          setup = step;
          setDaemonState({ phase: 'setup', runtime, setup });
        }
        if (!step?.totalBytes) output.appendLine(`[bootstrap] ${message}`);
        onReport?.(message, percent);
      };
      if (!runtime.jmeterHome) {
        await bootstrapJMeter(report, controller.signal);
      }
      controller.signal.throwIfAborted();
      if (!runtime.daemonJar) {
        await bootstrapFeatherWandJar(releaseRepo, report, controller.signal);
      }
      controller.signal.throwIfAborted();
    };

    setDaemonState({ phase: 'setup', runtime });
    try {
      if (editorProvider?.hasVisiblePanel) {
        await download();
      } else {
        await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: 'Feather Wand: Setting up JMeter', cancellable: true },
          (progress, token) => {
            token.onCancellationRequested(() => controller.abort());
            return download((message) => progress.report({ message }));
          },
        );
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const detail = err instanceof Error ? err.message : String(err);
        output.appendLine(`[bootstrap] failed: ${detail}`);
        setDaemonState({
          phase: 'failed',
          runtime,
          failure: describeSetupFailure(detail, setup?.step ?? (runtime.jmeterHome ? 'plugin' : 'jmeter')),
        });
        throw err;
      }
      output.appendLine('[bootstrap] cancelled');
      isSetupDeclined = true;
    }
    const updated = await getRuntimeStatus();
    setDaemonState({ phase: updated.ready ? 'idle' : 'needsRuntime', runtime: updated });
    return updated;
  };

  const resetDaemonAndReconnect = async (): Promise<RuntimeStatus> => {
    startGeneration += 1;
    setupController?.abort();
    // Cleared first, so panels do not report the closing event stream as an error.
    daemonClient = undefined;
    setDaemonState({ phase: 'idle' });
    await daemonProcess.stop();
    await daemonStartPromise?.catch(() => undefined);
    const status = await getRuntimeStatus();
    if (editorProvider) {
      await editorProvider.reconnectAll();
    }
    return status;
  };

  const updatePlugin = async (version: string) => {
    try {
      const isWorking = async () => {
        const health = await daemonClient?.health();
        return Boolean(health?.busy || health?.running);
      };
      if (await isWorking()) {
        vscode.window.showWarningMessage('Feather Wand is still working. Stop it or wait for it to finish, then choose Update again.');
        void offerPluginUpdate(version);
        return;
      }
      const cfg = vscode.workspace.getConfiguration('featherWand');
      const releaseRepo = getGlobalString(cfg, 'releaseRepo', 'QAInsights/jmeter-ai') || 'QAInsights/jmeter-ai';
      const jar = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Feather Wand: Updating the plugin',
          cancellable: true,
        },
        (progress, token) => {
          const controller = new AbortController();
          token.onCancellationRequested(() => controller.abort());
          return bootstrapFeatherWandJar(releaseRepo, (message) => progress.report({ message }), controller.signal);
        },
      );
      if (isOlderPlugin(jar, RECOMMENDED_PLUGIN_VERSION)) {
        vscode.window.showWarningMessage(
          `Feather Wand plugin ${RECOMMENDED_PLUGIN_VERSION} is not available from ${releaseRepo} yet. Try again later.`,
        );
        return;
      }
      if ((await getRuntimeStatus()).daemonJar !== jar) {
        await cfg.update('daemonJarPath', jar, vscode.ConfigurationTarget.Global);
      }
      if (await isWorking()) {
        vscode.window.showInformationMessage(`${path.basename(jar)} is ready. Reload the window to use it when the current work finishes.`);
        return;
      }
      await resetDaemonAndReconnect();
      // Without an open Agent View nothing else restarts it, and the MCP server would stay offline.
      await ensureDaemon();
      vscode.window.showInformationMessage(`Feather Wand now uses ${path.basename(jar)}.`);
    } catch (err) {
      vscode.window.showErrorMessage(`Plugin update failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const offerPluginUpdate = async (version: string) => {
    const choice = await vscode.window.showInformationMessage(
      `Some Plan Peek features need Feather Wand plugin ${RECOMMENDED_PLUGIN_VERSION} or newer. You have ${version}. Updating changes the copy VS Code uses, not the one in JMeter.`,
      'Update plugin',
      'Not now',
    );
    if (choice === 'Update plugin') await updatePlugin(version);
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
      return resetDaemonAndReconnect();
    }
    return getRuntimeStatus();
  };

  const selectJava = async (): Promise<RuntimeStatus> => {
    const picked = await vscode.window.showOpenDialog({
      canSelectFiles: true,
      canSelectFolders: process.platform === 'darwin',
      canSelectMany: false,
      openLabel: 'Select java',
      title: 'Select the java program in a Java 17 or newer bin folder',
    });
    if (picked && picked[0]) {
      const macHome = path.join(picked[0].fsPath, 'Contents', 'Home');
      await vscode.workspace.getConfiguration('featherWand').update(
        'javaPath',
        fs.existsSync(macHome) ? macHome : picked[0].fsPath,
        vscode.ConfigurationTarget.Global,
      );
      return resetDaemonAndReconnect();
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
      return resetDaemonAndReconnect();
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
    const generation = ++startGeneration;
    // A start replaced by a restart must not overwrite the state of the new one.
    const report = (state: DaemonState) => {
      if (generation === startGeneration) setDaemonState(state);
    };
    daemonStartPromise = (async () => {
      let startedAt = Date.now();
      report({ phase: 'checking', elapsedMs: 0 });
      let runtime = await getRuntimeStatus();
      if (!runtime.ready && !isSetupDeclined) {
        const auto = vscode.workspace.getConfiguration('featherWand').get<boolean>('autoBootstrap', false);
        if (auto && runtime.javaVersion !== null && runtime.javaVersion >= 17) {
          runtime = await bootstrapAll();
          startedAt = Date.now();
        }
      }
      if (!runtime.ready) {
        report({ phase: 'needsRuntime', runtime });
        throw new Error(runtime.issues.join(' '));
      }
      if (generation !== startGeneration) {
        throw new Error('JMeter was restarted.');
      }
      report({ phase: 'starting', runtime, elapsedMs: Date.now() - startedAt });
      let handshake: DaemonHandshake;
      try {
        handshake = await daemonProcess.start({
          runtime,
          initialPlan: planPath,
          onLog: (line) => output.appendLine(line),
          onExit: (code, signal, isCrash) => {
            output.appendLine(`[daemon] exited (code=${code}, signal=${signal})`);
            if (generation !== startGeneration) return;
            daemonClient = undefined;
            sidebar.update(runtime, null);
            mcpProvider.notifyChanged();
            if (isCrash) report({ phase: 'stopped', runtime });
          },
        });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        report({
          phase: 'failed',
          runtime,
          elapsedMs: Date.now() - startedAt,
          failure: describeStartFailure(detail, runtime),
        });
        throw err;
      }
      if (generation !== startGeneration) {
        throw new Error('JMeter was restarted.');
      }
      const client = new DaemonClient(handshake);
      daemonClient = client;
      sidebar.update(runtime, handshake.mcpUrl);
      mcpProvider.notifyChanged();
      output.appendLine(`[daemon] ready at ${handshake.url} (MCP: ${handshake.mcpUrl})`);
      report({ phase: 'ready', runtime, elapsedMs: Date.now() - startedAt });
      if (!isUpdateOffered && isOlderPlugin(handshake.version, RECOMMENDED_PLUGIN_VERSION)) {
        isUpdateOffered = true;
        void offerPluginUpdate(handshake.version);
      }
      return client;
    })().finally(() => {
      daemonStartPromise = undefined;
    });
    return daemonStartPromise;
  };

  const ensurePlanActiveOnDaemon = async (
    planPath: string,
    openDoc?: vscode.TextDocument,
  ): Promise<DaemonClient> => {
    const resolvedPlan = path.resolve(planPath);
    const client = await ensureDaemon(resolvedPlan);
    const doc =
      openDoc ??
      vscode.workspace.textDocuments.find(
        (d) => d.uri.scheme === 'file' && path.resolve(d.uri.fsPath) === resolvedPlan,
      );
    const current = await client.getPlan(false);
    const matchesCurrent =
      current.planPath !== null && path.resolve(current.planPath) === resolvedPlan;

    if (doc && doc.isDirty && doc.getText().trim().length > 0) {
      await client.reloadPlan(doc.getText(), resolvedPlan, true);
    } else if (!matchesCurrent) {
      if (doc && doc.getText().trim().length > 0) {
        await client.reloadPlan(doc.getText(), resolvedPlan, doc.isDirty);
      } else if (fs.existsSync(resolvedPlan)) {
        await client.openPlan(resolvedPlan);
      } else {
        throw new Error(`Test plan not found: ${resolvedPlan}`);
      }
    }
    return client;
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

  editorProvider = new JmxAgentViewProvider(context, {
    getRuntimeStatus,
    ensureDaemon,
    getDaemonClient: () => daemonClient,
    setUpRuntime: async () => {
      isSetupDeclined = false;
      return bootstrapAll();
    },
    cancelSetup: () => setupController?.abort(),
    restartDaemon: resetDaemonAndReconnect,
    showLog: () => output.show(true),
    selectJava,
    selectJMeterHome,
    selectDaemonJar,
    copyMcpConfig,
  });

  const jmxFixer = new JmxFixer(editorProvider);
  editorProvider.setProblemSource(jmxFixer);

  context.subscriptions.push(
    jmxFixer,
    vscode.window.registerCustomEditorProvider(JmxAgentViewProvider.viewType, editorProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.workspace.registerFileSystemProvider(
      GROOVY_SCHEME,
      new GroovyScriptProvider((planPath) => ensurePlanActiveOnDaemon(planPath)),
      { isCaseSensitive: true },
    ),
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
    vscode.commands.registerCommand('featherWand.newTestPlan', async (contextUri?: vscode.Uri) => {
      const isDiskBackedScheme = (scheme: string) => scheme === 'file' || scheme === 'vscode-remote';

      let targetDir: vscode.Uri | undefined;
      if (contextUri) {
        if (!isDiskBackedScheme(contextUri.scheme)) {
          vscode.window.showErrorMessage(
            'Feather Wand requires a local or remote disk-backed workspace to create and run .jmx test plans.',
          );
          return;
        }
        try {
          const stat = await vscode.workspace.fs.stat(contextUri);
          targetDir =
            (stat.type & vscode.FileType.Directory) !== 0
              ? contextUri
              : vscode.Uri.joinPath(contextUri, '..');
        } catch {
          targetDir = undefined;
        }
      }
      if (!targetDir) {
        const folders = vscode.workspace.workspaceFolders ?? [];
        if (folders.length === 1) {
          targetDir = folders[0].uri;
        } else if (folders.length > 1) {
          const activeUri = vscode.window.activeTextEditor?.document.uri;
          const activeFolder = activeUri ? vscode.workspace.getWorkspaceFolder(activeUri) : undefined;
          if (activeFolder) {
            targetDir = activeFolder.uri;
          } else {
            const picked = await vscode.window.showWorkspaceFolderPick({
              placeHolder: 'Select folder for the new JMeter Test Plan (.jmx)',
            });
            if (!picked) {
              return;
            }
            targetDir = picked.uri;
          }
        }
      }

      if (targetDir && !isDiskBackedScheme(targetDir.scheme)) {
        vscode.window.showErrorMessage(
          'Feather Wand requires a local or remote disk-backed workspace to create and run .jmx test plans.',
        );
        return;
      }

      let target: vscode.Uri | undefined;
      if (targetDir) {
        let existingEntries: string[] = [];
        try {
          const entries = await vscode.workspace.fs.readDirectory(targetDir);
          existingEntries = entries.map(([name]) => name);
        } catch {
          existingEntries = [];
        }
        const existingLower = new Set(existingEntries.map((name) => name.toLowerCase()));
        const defaultName = suggestDefaultJmxName(existingEntries);
        const relDir = vscode.workspace.asRelativePath(targetDir, false) || targetDir.path;

        const entered = await vscode.window.showInputBox({
          title: 'Feather Wand: New JMeter Test Plan',
          prompt: `Filename in ${relDir} — opens directly in Feather Wand chat`,
          value: defaultName,
          valueSelection: [0, Math.max(0, defaultName.length - 4)],
          validateInput: (val) => {
            const checked = normalizeJmxFilename(val);
            if (!checked.ok) {
              return checked.error;
            }
            if (existingLower.has(checked.filename.toLowerCase())) {
              return `A file named "${checked.filename}" already exists in this folder.`;
            }
            return undefined;
          },
        });
        if (entered === undefined) {
          return;
        }
        const normalized = normalizeJmxFilename(entered);
        if (!normalized.ok) {
          vscode.window.showErrorMessage(normalized.error);
          return;
        }
        target = vscode.Uri.joinPath(targetDir, normalized.filename);
        let alreadyExists = false;
        try {
          await vscode.workspace.fs.stat(target);
          alreadyExists = true;
        } catch {
          alreadyExists = false;
        }
        if (alreadyExists) {
          vscode.window.showErrorMessage(`"${normalized.filename}" already exists.`);
          return;
        }
        try {
          if (target.scheme === 'file') {
            await fs.promises.writeFile(target.fsPath, EMPTY_JMX_TEMPLATE, { encoding: 'utf8', flag: 'wx' });
          } else {
            await vscode.workspace.fs.writeFile(target, Buffer.from(EMPTY_JMX_TEMPLATE, 'utf8'));
          }
        } catch (err) {
          const code = (err as NodeJS.ErrnoException)?.code;
          if (code === 'EEXIST') {
            vscode.window.showErrorMessage(`"${normalized.filename}" already exists.`);
          } else {
            vscode.window.showErrorMessage(
              `Could not create test plan: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
          return;
        }
      } else {
        target = await vscode.window.showSaveDialog({
          filters: { 'JMeter Test Plan': ['jmx'] },
          saveLabel: 'Create Test Plan',
        });
        if (!target) {
          return;
        }
        if (!isDiskBackedScheme(target.scheme)) {
          vscode.window.showErrorMessage(
            'Feather Wand requires a local or remote disk-backed workspace to create and run .jmx test plans.',
          );
          return;
        }
        await vscode.workspace.fs.writeFile(target, Buffer.from(EMPTY_JMX_TEMPLATE, 'utf8'));
      }

      sidebar.refresh();
      await vscode.commands.executeCommand('vscode.openWith', target, JmxAgentViewProvider.viewType);
    }),
    vscode.commands.registerCommand('featherWand.openOrNewTestPlan', async () => {
      const activeJmx = resolveActiveJmxTarget();
      if (activeJmx) {
        await vscode.commands.executeCommand(
          'vscode.openWith',
          vscode.Uri.file(activeJmx.fsPath),
          JmxAgentViewProvider.viewType,
        );
        return;
      }
      await vscode.commands.executeCommand('featherWand.newTestPlan');
    }),
    vscode.commands.registerCommand('featherWand.runSmokeTest', async () => {
      const target = resolveActiveJmxTarget();
      if (!target) {
        vscode.window.showWarningMessage('Open a .jmx test plan before running a headless smoke test.');
        return;
      }
      try {
        const client = await ensurePlanActiveOnDaemon(target.fsPath, target.document);
        const res = await client.runSmoke(1, 1, 60);
        vscode.window.showInformationMessage(
          `Feather Wand Smoke Test (${path.basename(target.fsPath)}): ${res.passed}/${res.totalSamples} passed (${res.elapsedMs} ms)`,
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
        const updated = await bootstrapAll();
        if (updated.ready) {
          await resetDaemonAndReconnect();
        }
      } else if (action.id === 'jmeterHome') {
        await selectJMeterHome();
      } else if (action.id === 'jar') {
        await selectDaemonJar();
      }
    }),
    vscode.commands.registerCommand('featherWand.connectProvider', () => {
      editorProvider?.broadcast({ type: 'openProviderSetup' });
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
