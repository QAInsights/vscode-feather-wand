import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { DaemonClient } from '../daemon/daemonClient';
import type { PlanSnapshot, RuntimeStatus } from '../daemon/types';
import { GroovyScriptProvider } from './groovyScriptProvider';
import { hashJmx, shouldSyncDocumentToDaemon } from './jmxSync';

export interface AgentViewHostHooks {
  getRuntimeStatus: () => Promise<RuntimeStatus>;
  ensureDaemon: (planPath?: string) => Promise<DaemonClient>;
  getDaemonClient: () => DaemonClient | undefined;
  bootstrapAll: (onProgress: (msg: string, pct?: number) => void) => Promise<RuntimeStatus>;
  selectJMeterHome: () => Promise<RuntimeStatus>;
  selectDaemonJar: () => Promise<RuntimeStatus>;
  copyMcpConfig: () => Promise<void>;
}

interface WebviewMessage {
  type: string;
  [key: string]: unknown;
}

/**
 * Custom editor for `*.jmx` files rendering the full 3-pane Feather Wand
 * Agent View (Chats sidebar + Chat/Agent transcript + Live Test plan Peek)
 * with strict CSP, zero Bearer token exposure to the Webview, and two-way
 * SHA-256-guarded document synchronization.
 */
export class JmxAgentViewProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'featherWand.agentView';

  private readonly activePanels = new Set<vscode.WebviewPanel>();

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly hooks: AgentViewHostHooks,
  ) {}

  broadcast(message: unknown) {
    for (const panel of this.activePanels) {
      panel.webview.postMessage(message);
    }
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    this.activePanels.add(webviewPanel);
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
        vscode.Uri.joinPath(this.context.extensionUri, 'media'),
      ],
    };
    webviewPanel.webview.html = this.buildHtml(webviewPanel.webview);

    let lastSyncedHash: string | null = null;
    let applyingFromDaemon = false;
    let unsubscribeSse: (() => void) | null = null;
    let client: DaemonClient | undefined;

    const post = (msg: WebviewMessage) => webviewPanel.webview.postMessage(msg);

    const syncDaemonToDocument = async (snap: PlanSnapshot) => {
      if (!snap.xml || !snap.dirty) {
        return;
      }
      const nextHash = hashJmx(snap.xml);
      if (nextHash === lastSyncedHash) {
        return;
      }
      lastSyncedHash = nextHash;
      applyingFromDaemon = true;
      try {
        const edit = new vscode.WorkspaceEdit();
        const fullRange = new vscode.Range(
          document.positionAt(0),
          document.positionAt(document.getText().length),
        );
        edit.replace(document.uri, fullRange, snap.xml);
        await vscode.workspace.applyEdit(edit);
      } finally {
        applyingFromDaemon = false;
      }
    };

    const connectAndLoad = async () => {
      const runtime = await this.hooks.getRuntimeStatus();
      post({ type: 'runtimeStatus', runtime });
      if (!runtime.ready) {
        post({ type: 'openRuntimeSetup', runtime });
        return;
      }
      try {
        post({ type: 'status', message: 'Starting Feather Wand headless daemon...' });
        client = await this.hooks.ensureDaemon(document.uri.fsPath);
        const xmlText = document.getText();
        let plan: PlanSnapshot;
        if (xmlText.trim().length > 0 && document.isDirty) {
          plan = await client.reloadPlan(xmlText, document.uri.fsPath, true);
        } else if (fs.existsSync(document.uri.fsPath)) {
          plan = await client.openPlan(document.uri.fsPath);
        } else {
          plan = await client.newPlan();
        }
        lastSyncedHash = hashJmx(xmlText);

        const [models, sessions, providers, quickReplies, prompts, health] = await Promise.all([
          client.listModels(false),
          client.listSessions(),
          client.listProviders(),
          client.getQuickReplies(),
          client.getPrompts(),
          client.health(),
        ]);

        const config = vscode.workspace.getConfiguration('featherWand');
        post({
          type: 'init',
          plan,
          models,
          sessions,
          providers,
          quickReplies: quickReplies.replies,
          prompts: prompts.prompts,
          version: health.version,
          mcpUrl: health.mcpUrl,
          defaultReviewMode: config.get<string>('defaultReviewMode', 'review'),
          runtime,
        });

        unsubscribeSse?.();
        unsubscribeSse = client.subscribeEvents(
          async (event) => {
            post({ type: 'sse', eventType: event.type, data: event.data });
            if (event.type === 'plan_changed' && client) {
              try {
                const updated = await client.getPlan(true);
                if (
                  updated.planPath &&
                  path.resolve(updated.planPath) === path.resolve(document.uri.fsPath)
                ) {
                  await syncDaemonToDocument(updated);
                }
              } catch {
                // ignore transient fetch errors while daemon closes
              }
            }
            if (event.type === 'chat_completed' && client) {
              const refreshed = await client.listSessions().catch(() => null);
              if (refreshed) {
                post({ type: 'sessionsUpdated', sessions: refreshed });
              }
            }
          },
          (err) => {
            post({ type: 'daemonError', error: err.message });
          },
        );
      } catch (err) {
        post({ type: 'daemonError', error: err instanceof Error ? err.message : String(err) });
      }
    };

    const docListener = vscode.workspace.onDidChangeTextDocument(async (event) => {
      if (event.document.uri.toString() !== document.uri.toString()) {
        return;
      }
      if (applyingFromDaemon || !client) {
        return;
      }
      const text = event.document.getText();
      if (!shouldSyncDocumentToDaemon(text, lastSyncedHash)) {
        return;
      }
      lastSyncedHash = hashJmx(text);
      try {
        const plan = await client.reloadPlan(text, document.uri.fsPath, event.document.isDirty);
        post({ type: 'planUpdated', plan });
      } catch {
        // user may be mid-edit in raw XML view
      }
    });

    const saveListener = vscode.workspace.onDidSaveTextDocument(async (savedDoc) => {
      if (savedDoc.uri.toString() !== document.uri.toString() || !client) {
        return;
      }
      const text = savedDoc.getText();
      if (!shouldSyncDocumentToDaemon(text, lastSyncedHash)) {
        return;
      }
      lastSyncedHash = hashJmx(text);
      try {
        const plan = await client.reloadPlan(text, document.uri.fsPath, false);
        post({ type: 'planUpdated', plan });
      } catch {
        // ignore transient errors if XML is invalid
      }
    });

    const viewStateListener = webviewPanel.onDidChangeViewState(async (e) => {
      if (!e.webviewPanel.active || !client) {
        return;
      }
      try {
        const current = await client.getPlan(false);
        const matches =
          current.planPath !== null &&
          path.resolve(current.planPath) === path.resolve(document.uri.fsPath);
        if (!matches) {
          const text = document.getText();
          const plan =
            text.trim().length > 0 && document.isDirty
              ? await client.reloadPlan(text, document.uri.fsPath, true)
              : fs.existsSync(document.uri.fsPath)
                ? await client.openPlan(document.uri.fsPath)
                : await client.newPlan();
          lastSyncedHash = hashJmx(text);
          post({ type: 'planUpdated', plan });
        }
      } catch {
        // daemon may be restarting
      }
    });

    const msgListener = webviewPanel.webview.onDidReceiveMessage(async (msg: WebviewMessage) => {
      try {
        switch (msg.type) {
          case 'ready':
            await connectAndLoad();
            break;
          case 'openRawXml':
            await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
            break;
          case 'copyMcpConfig':
            await this.hooks.copyMcpConfig();
            break;
          case 'runtimeBootstrap': {
            const updated = await this.hooks.bootstrapAll((message, percent) => {
              post({ type: 'bootstrapProgress', message, percent });
            });
            post({ type: 'runtimeStatus', runtime: updated });
            if (updated.ready) {
              await connectAndLoad();
            }
            break;
          }
          case 'runtimeSelectJMeterHome': {
            const updated = await this.hooks.selectJMeterHome();
            post({ type: 'runtimeStatus', runtime: updated });
            if (updated.ready) {
              await connectAndLoad();
            }
            break;
          }
          case 'runtimeSelectJar': {
            const updated = await this.hooks.selectDaemonJar();
            post({ type: 'runtimeStatus', runtime: updated });
            if (updated.ready) {
              await connectAndLoad();
            }
            break;
          }
          case 'savePlan': {
            if (!client) {
              break;
            }
            if (document.isDirty) {
              await document.save();
            }
            const saved = await client.savePlan(document.uri.fsPath);
            if (saved.xml) {
              lastSyncedHash = hashJmx(saved.xml);
            }
            post({ type: 'planUpdated', plan: saved });
            vscode.window.setStatusBarMessage('Feather Wand: Test plan saved.', 3000);
            break;
          }
          case 'runSmoke': {
            if (!client) {
              break;
            }
            post({ type: 'smokeRunning', running: true });
            try {
              const res = await client.runSmoke(
                Number(msg.threads ?? 1),
                Number(msg.loops ?? 1),
                Number(msg.timeoutSeconds ?? 60),
              );
              post({ type: 'smokeDone', result: res });
            } finally {
              post({ type: 'smokeRunning', running: false });
            }
            break;
          }
          case 'selectElement': {
            if (!client) {
              break;
            }
            const details = await client.getElement(String(msg.id ?? ''));
            post({ type: 'elementDetails', details });
            break;
          }
          case 'editGroovyScript': {
            const elementId = String(msg.id ?? '');
            const lang = String(msg.language ?? 'groovy');
            const uri = GroovyScriptProvider.uriFor(elementId, lang);
            const doc = await vscode.workspace.openTextDocument(uri);
            await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false });
            break;
          }
          case 'runPreflight': {
            if (!client) {
              break;
            }
            const result = await client.getPreflight();
            post({ type: 'preflightResult', findings: result.findings });
            break;
          }
          case 'pickAttachment': {
            if (!client) {
              break;
            }
            const picked = await vscode.window.showOpenDialog({
              canSelectMany: true,
              openLabel: 'Attach to Feather Wand',
              filters: {
                'JMeter & API files': ['jtl', 'csv', 'log', 'txt', 'json', 'yaml', 'yml', 'har', 'xml', 'groovy'],
              },
            });
            if (!picked) {
              break;
            }
            for (const uri of picked) {
              const content = await fs.promises.readFile(uri.fsPath, 'utf8');
              const added = await client.addAttachment(path.basename(uri.fsPath), content, 'smart');
              post({ type: 'attachmentAdded', attachment: added });
            }
            break;
          }
          case 'removeAttachment': {
            if (client) {
              await client.removeAttachment(String(msg.id ?? ''));
            }
            break;
          }
          case 'sendMessage': {
            if (!client) {
              break;
            }
            await client.sendMessage({
              message: String(msg.message ?? ''),
              model: String(msg.model ?? ''),
              mode: msg.mode === 'chat' ? 'chat' : 'agent',
              reviewMode: (msg.reviewMode as 'review' | 'auto-edits' | 'full-auto') ?? 'review',
              attachmentIds: Array.isArray(msg.attachmentIds) ? msg.attachmentIds.map(String) : [],
            });
            break;
          }
          case 'stopChat':
            await client?.stopChat();
            break;
          case 'decideReview':
            await client?.decideReview(
              String(msg.proposalId ?? ''),
              Array.isArray(msg.selectedIds) ? msg.selectedIds.map(String) : [],
              Boolean(msg.acceptForRun),
              Boolean(msg.reject),
            );
            break;
          case 'undoReview':
            await client?.undoReview(String(msg.proposalId ?? ''));
            break;
          case 'answerQuestion':
            await client?.answerQuestion(
              String(msg.questionId ?? ''),
              (msg.answers as Array<{ selected: string[]; text: string; skipped: boolean }>) ?? [],
              Boolean(msg.cancelled),
            );
            break;
          case 'decideConfirm':
            await client?.decideConfirmation(String(msg.confirmId ?? ''), Boolean(msg.allow));
            break;
          case 'newSession': {
            if (!client) {
              break;
            }
            await client.newSession();
            const sessions = await client.listSessions();
            post({ type: 'sessionReset', sessions });
            break;
          }
          case 'loadSession': {
            if (!client) {
              break;
            }
            const loaded = await client.loadSession(String(msg.id ?? ''));
            post({ type: 'sessionLoaded', session: loaded });
            break;
          }
          case 'sessionAction': {
            if (!client) {
              break;
            }
            await client.sessionAction(
              String(msg.id ?? ''),
              String(msg.action ?? ''),
              msg.value ? String(msg.value) : undefined,
            );
            const sessions = await client.listSessions();
            post({ type: 'sessionsUpdated', sessions });
            break;
          }
          case 'refreshModels': {
            if (!client) {
              break;
            }
            const models = await client.listModels(true);
            post({ type: 'modelsUpdated', models });
            break;
          }
          case 'togglePin': {
            if (!client) {
              break;
            }
            await client.togglePin(String(msg.id ?? ''));
            const models = await client.listModels(false);
            post({ type: 'modelsUpdated', models });
            break;
          }
          case 'updateReasoning':
            await client?.updateReasoning(Boolean(msg.enabled), String(msg.effort ?? 'medium'));
            break;
          case 'testProvider': {
            if (!client) {
              break;
            }
            const result = await client.testProvider({
              id: String(msg.id ?? ''),
              apiKey: msg.apiKey ? String(msg.apiKey) : undefined,
              baseUrl: msg.baseUrl ? String(msg.baseUrl) : undefined,
              port: msg.port ? Number(msg.port) : undefined,
            });
            post({ type: 'providerTestResult', result });
            break;
          }
          case 'saveProvider': {
            if (!client) {
              break;
            }
            const models = await client.saveProvider({
              id: String(msg.id ?? ''),
              apiKey: msg.apiKey ? String(msg.apiKey) : undefined,
              baseUrl: msg.baseUrl ? String(msg.baseUrl) : undefined,
              extraHeaders: msg.extraHeaders ? String(msg.extraHeaders) : undefined,
              models: msg.models ? String(msg.models) : undefined,
              port: msg.port ? Number(msg.port) : undefined,
            });
            const providers = await client.listProviders();
            post({ type: 'providerSaved', models, providers });
            break;
          }
          case 'copyText':
            await vscode.env.clipboard.writeText(String(msg.text ?? ''));
            break;
        }
      } catch (err) {
        post({ type: 'toastError', error: err instanceof Error ? err.message : String(err) });
      }
    });

    webviewPanel.onDidDispose(() => {
      this.activePanels.delete(webviewPanel);
      unsubscribeSse?.();
      docListener.dispose();
      saveListener.dispose();
      viewStateListener.dispose();
      msgListener.dispose();
    });
  }

  private buildHtml(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('base64');
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.css'));
    const csp = [
      `default-src 'none'`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      `img-src ${webview.cspSource} data:`,
      `font-src ${webview.cspSource}`,
    ].join('; ');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Feather Wand Agent View</title>
  <link rel="stylesheet" href="${styleUri}" />
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
