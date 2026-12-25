import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { DaemonState } from '../daemon/daemonState';
import type { DaemonClient } from '../daemon/daemonClient';
import type { LoadedSession, PlanSnapshot, RuntimeStatus, SessionsResponse } from '../daemon/types';
import { GroovyScriptProvider } from './groovyScriptProvider';
import { hasBalancedTags, locateElement } from './jmxLocator';
import { findJmxProblems } from './jmxProblems';
import { DocumentReloadTracker, hashJmx, shouldSyncDocumentToDaemon } from './jmxSync';
import { pickSessionToRestore } from './sessionRestore';

export interface AgentViewHostHooks {
  getRuntimeStatus: () => Promise<RuntimeStatus>;
  ensureDaemon: (planPath?: string) => Promise<DaemonClient>;
  getDaemonClient: () => DaemonClient | undefined;
  setUpRuntime: () => Promise<RuntimeStatus>;
  cancelSetup: () => void;
  restartDaemon: () => Promise<RuntimeStatus>;
  showLog: () => void;
  selectJava: () => Promise<RuntimeStatus>;
  selectJMeterHome: () => Promise<RuntimeStatus>;
  selectDaemonJar: () => Promise<RuntimeStatus>;
  copyMcpConfig: () => Promise<void>;
}

export interface ChatReply {
  document: vscode.TextDocument;
  text: string;
  /** False when the reply was stopped or failed. */
  isComplete: boolean;
}

/** The parts of the JMX fixer the panel needs. */
export interface JmxProblemSource {
  onDidChangeProblems: vscode.Event<vscode.TextDocument>;
  /** Added to a chat message while a suggested fix can still be changed. */
  followUpNote: (document: vscode.TextDocument) => string;
  problemsFor: (document: vscode.TextDocument) => { message: string; line: number; start: number }[];
}

interface WebviewMessage {
  type: string;
  [key: string]: unknown;
}

const TURN_SCOPED_EVENTS = new Set([
  'chat_started',
  'chat_token',
  'chat_reasoning',
  'routing_notice',
  'triage_notice',
  'tool_started',
  'tool_progress',
  'tool_completed',
  'review_requested',
  'review_completed',
  'question_requested',
  'confirm_requested',
  'smoke_run',
  'chat_completed',
]);

const COMPOSER_HEIGHT_STATE_KEY = 'featherWand.composerHeight';

/**
 * Custom editor for `*.jmx` files rendering the full 3-pane Feather Wand
 * Agent View (Chats sidebar + Chat/Agent transcript + Live Test plan Peek)
 * with strict CSP, zero Bearer token exposure to the Webview, and two-way
 * SHA-256-guarded document synchronization.
 */
export class JmxAgentViewProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'featherWand.agentView';

  private readonly activePanels = new Set<vscode.WebviewPanel>();
  private readonly reconnectCallbacks = new Map<vscode.WebviewPanel, () => Promise<void>>();
  /** Connects panels that are open but not connected, without disturbing the others. */
  private readonly connectIfNeededCallbacks = new Map<vscode.WebviewPanel, () => Promise<void>>();
  private daemonState: DaemonState = { phase: 'idle' };
  private connectQueue: Promise<void> = Promise.resolve();
  /** Peek state per plan, kept for this VS Code session only. */
  private readonly peekStates = new Map<string, unknown>();
  private problemSource: JmxProblemSource | undefined;
  private readonly replied = new vscode.EventEmitter<ChatReply>();
  readonly onDidReply = this.replied.event;
  /** Open Agent Views by plan; `ready` once the chat can send. */
  private readonly planPanels = new Map<string, { panel: vscode.WebviewPanel; ready: boolean }>();
  private readonly queuedFixes = new Map<string, { text: string; prompt: string }>();
  private panelSeq = 0;
  private inFlightTurn: { turnId: string; sessionId: string; panelId: number } | null = null;
  private lastCorrelationScanPanelId: number | null = null;
  private lastCorrelationScanId: string | null = null;
  private activeRecordingPanelId: number | null = null;
  private lastRecordedPanelId: number | null = null;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly hooks: AgentViewHostHooks,
  ) {}

  /** Sends a message in Chat mode from the plan's Agent View, opening the view when needed. */
  async sendToChat(document: vscode.TextDocument, message: { text: string; prompt: string }): Promise<void> {
    if (this.inFlightTurn) {
      throw new Error('Wait for the current reply to finish, or stop it first.');
    }
    const key = document.uri.toString();
    const open = this.planPanels.get(key);
    if (open?.ready) {
      open.panel.reveal(open.panel.viewColumn);
      await open.panel.webview.postMessage({ type: 'sendFix', ...message });
      return;
    }
    this.queuedFixes.set(key, message);
    if (open) {
      open.panel.reveal(open.panel.viewColumn);
    } else {
      await vscode.commands.executeCommand('vscode.openWith', document.uri, JmxAgentViewProvider.viewType, vscode.ViewColumn.Beside);
    }
  }

  setProblemSource(source: JmxProblemSource) {
    this.problemSource = source;
  }

  broadcast(message: unknown) {
    for (const panel of this.activePanels) {
      panel.webview.postMessage(message);
    }
  }

  get hasVisiblePanel(): boolean {
    return Array.from(this.activePanels).some((panel) => panel.visible);
  }

  setDaemonState(state: DaemonState) {
    this.daemonState = state;
    this.broadcast({ type: 'daemonState', state });
    if (state.phase === 'stopped') this.forgetRunningWork();
    if (state.phase !== 'ready') {
      for (const planPanel of this.planPanels.values()) planPanel.ready = false;
    }
    if (state.phase === 'ready') {
      void this.connectInTurn(this.connectIfNeededCallbacks);
    }
  }

  /**
   * The daemon holds one plan at a time, so panels that load together would show each other's plan.
   * The active panel goes last and leaves its plan loaded.
   */
  private connectInTurn(callbacks: Map<vscode.WebviewPanel, () => Promise<void>>): Promise<void> {
    const panels = [...callbacks.keys()].sort((a, b) => Number(a.active) - Number(b.active));
    for (const panel of panels) {
      this.connectQueue = this.connectQueue.then(() => callbacks.get(panel)?.()).catch(() => undefined);
    }
    return this.connectQueue;
  }

  private forgetRunningWork() {
    this.inFlightTurn = null;
    this.lastCorrelationScanPanelId = null;
    this.lastCorrelationScanId = null;
    this.activeRecordingPanelId = null;
    this.lastRecordedPanelId = null;
  }

  /** Reconnects all open Agent View panels after a daemon restart or runtime change. */
  async reconnectAll(): Promise<void> {
    this.forgetRunningWork();
    this.broadcast({ type: 'connection', step: 'daemon' });
    await this.connectInTurn(this.reconnectCallbacks);
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    const panelId = ++this.panelSeq;
    this.activePanels.add(webviewPanel);
    const planKey = document.uri.toString();
    const planPanel = { panel: webviewPanel, ready: false };
    this.planPanels.set(planKey, planPanel);
    webviewPanel.iconPath = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'feather-wand-32.png');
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
    let connectGeneration = 0;
    let isConnecting = false;
    let isWebviewReady = false;
    let firstSuccessfulConnect = false;
    let client: DaemonClient | undefined;
    let panelSessionId: string | null = null;
    const reloadTracker = new DocumentReloadTracker();

    const post = (msg: WebviewMessage) => webviewPanel.webview.postMessage(msg);

    const isSamePlan = (planPath: string | null | undefined): boolean =>
      Boolean(planPath && path.resolve(planPath) === path.resolve(document.uri.fsPath));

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

    const loadDocumentIntoDaemon = async (activeClient: DaemonClient): Promise<PlanSnapshot> => {
      const recStatus = await activeClient.getRecordStatus().catch(() => null);
      if (recStatus?.active) {
        const current = await activeClient.getPlan(false);
        if (!isSamePlan(current.planPath)) {
          throw new Error(
            'A recording is currently active on another test plan. Stop recording before switching plans.',
          );
        }
        return current;
      }
      const xmlText = document.getText();
      let plan: PlanSnapshot;
      if (xmlText.trim().length > 0 && document.isDirty) {
        plan = await reloadTracker.track(() => activeClient.reloadPlan(xmlText, document.uri.fsPath, true));
      } else if (fs.existsSync(document.uri.fsPath)) {
        plan = await activeClient.openPlan(document.uri.fsPath);
      } else {
        plan = await activeClient.newPlan();
      }
      lastSyncedHash = hashJmx(xmlText);
      return plan;
    };

    const ensureDocumentActiveOnDaemon = async (activeClient: DaemonClient): Promise<void> => {
      const current = await activeClient.getPlan(false);
      if (!isSamePlan(current.planPath)) {
        const plan = await loadDocumentIntoDaemon(activeClient);
        post({ type: 'planUpdated', plan });
      }
    };

    const ensureSessionActiveOnDaemon = async (activeClient: DaemonClient): Promise<void> => {
      if (!panelSessionId) {
        return;
      }
      const currentSessions = await activeClient.listSessions();
      if (currentSessions.activeSessionId === panelSessionId) {
        return;
      }
      try {
        await activeClient.loadSession(panelSessionId);
      } catch {
        const created = await activeClient.newSession();
        panelSessionId = created.sessionId;
      }
    };

    const connectAndLoad = async () => {
      const gen = ++connectGeneration;
      unsubscribeSse?.();
      unsubscribeSse = null;
      client = undefined;
      planPanel.ready = false;
      isConnecting = true;
      reloadTracker.reset();
      post({ type: 'connection', step: 'daemon' });

      let connectedClient: DaemonClient;
      try {
        connectedClient = await this.hooks.ensureDaemon(
          findJmxProblems(document.getText()).length === 0 ? document.uri.fsPath : undefined,
        );
      } catch {
        // The daemon state already tells every panel what went wrong.
        if (gen === connectGeneration) isConnecting = false;
        return;
      }
      try {
        if (gen !== connectGeneration) {
          return;
        }
        post({ type: 'connection', step: 'plan' });
        const plan = await loadDocumentIntoDaemon(connectedClient).catch((err: unknown) => {
          // Keep the chat usable for Fix with AI; the plan loads once its text is repaired.
          if (findJmxProblems(document.getText()).length === 0) throw err;
          return connectedClient.newPlan();
        });
        if (gen !== connectGeneration) {
          return;
        }
        client = connectedClient;

        post({ type: 'connection', step: 'data' });
        const [runtime, models, sessions, providers, quickReplies, prompts, health, daemonSettings] = await Promise.all([
          this.hooks.getRuntimeStatus(),
          connectedClient.listModels(false),
          connectedClient.listSessions(),
          connectedClient.listProviders(),
          connectedClient.getQuickReplies(),
          connectedClient.getPrompts(),
          connectedClient.health(),
          connectedClient.getSettings().catch(() => null),
        ]);
        if (gen !== connectGeneration) {
          return;
        }

        let restoredSession: LoadedSession | null = null;
        let resetSessions: SessionsResponse | null = null;
        if (!firstSuccessfulConnect) {
          if (daemonSettings?.sessionRestore) {
            const session = pickSessionToRestore(sessions, document.uri.fsPath);
            if (session) {
              try {
                restoredSession = await connectedClient.loadSession(session.id);
              } catch {
                restoredSession = null;
              }
              if (gen !== connectGeneration) {
                return;
              }
              if (restoredSession) {
                panelSessionId = restoredSession.id;
              }
            }
            if (!restoredSession) {
              const active = sessions.sessions.find((item) => item.id === sessions.activeSessionId);
              if (active && active.turnCount > 0) {
                const created = await connectedClient.newSession();
                if (gen !== connectGeneration) {
                  return;
                }
                panelSessionId = created.sessionId;
                resetSessions = await connectedClient.listSessions();
              } else {
                panelSessionId = sessions.activeSessionId || null;
              }
            }
          } else if (daemonSettings?.sessionRestore === false) {
            const active = sessions.sessions.find((session) => session.id === sessions.activeSessionId);
            if (active && active.turnCount > 0) {
              const created = await connectedClient.newSession();
              if (gen !== connectGeneration) {
                return;
              }
              panelSessionId = created.sessionId;
              resetSessions = await connectedClient.listSessions();
            } else {
              panelSessionId = sessions.activeSessionId || null;
            }
          } else {
            panelSessionId = panelSessionId || sessions.activeSessionId || null;
          }
        }
        if (gen !== connectGeneration) {
          return;
        }

        const config = vscode.workspace.getConfiguration('featherWand');
        post({
          type: 'init',
          plan,
          models,
          sessions,
          providers,
          quickReplies: quickReplies.replies,
          quickRepliesSendImmediately: quickReplies.sendImmediately,
          quickRepliesData: quickReplies,
          prompts: prompts.prompts,
          settings: daemonSettings,
          version: health.version,
          mcpUrl: health.mcpUrl,
          defaultReviewMode:
            daemonSettings?.defaultReviewMode || config.get<string>('defaultReviewMode', 'review'),
          runtime,
        });
        firstSuccessfulConnect = true;
        if (restoredSession) {
          post({ type: 'sessionLoaded', session: restoredSession });
        }
        if (resetSessions) {
          post({ type: 'sessionReset', sessions: resetSessions });
        }
        post({ type: 'connection', step: 'connected' });

        unsubscribeSse = connectedClient.subscribeEvents(
          async (event) => {
            if (gen !== connectGeneration || client !== connectedClient) {
              return;
            }
            if (event.type === 'plan_changed') {
              const eventPlanPath = typeof event.data.planPath === 'string' ? event.data.planPath : null;
              // An unsaved plan has no path. It stands in for a broken file, which only its own panel should show.
              if (eventPlanPath ? !isSamePlan(eventPlanPath) : !webviewPanel.active) {
                return;
              }
              post({ type: 'sse', eventType: event.type, data: event.data });
              const eventVersion = typeof event.data.version === 'number' ? event.data.version : undefined;
              if (await reloadTracker.isDocumentOriginated(eventVersion)) {
                return;
              }
              try {
                const updated = await connectedClient.getPlan(true);
                if (isSamePlan(updated.planPath) && !(await reloadTracker.isDocumentOriginated(updated.version))) {
                  await syncDaemonToDocument(updated);
                }
              } catch {
                // ignore transient fetch errors while daemon closes
              }
              return;
            }
            if (event.type === 'record_state' && event.data.active === false && this.activeRecordingPanelId === panelId) {
              this.activeRecordingPanelId = null;
            }

            const eventTurnId = typeof event.data.turnId === 'string' ? event.data.turnId : null;
            if (TURN_SCOPED_EVENTS.has(event.type) || eventTurnId !== null) {
              if (this.inFlightTurn) {
                const matchesPanel = this.inFlightTurn.panelId === panelId;
                const matchesTurn = !eventTurnId || eventTurnId === this.inFlightTurn.turnId;
                if (!matchesPanel || !matchesTurn) {
                  return;
                }
                if (event.type === 'chat_completed') {
                  this.inFlightTurn = null;
                }
              } else if (event.type === 'smoke_run') {
                const planName = typeof event.data.planName === 'string' ? event.data.planName : null;
                if (planName && planName !== path.basename(document.uri.fsPath) && !webviewPanel.active) {
                  return;
                }
              } else if (!webviewPanel.active) {
                return;
              }
            }

            if (event.type === 'record_state') {
              if (!event.data.active) {
                this.activeRecordingPanelId = null;
              }
              post({
                type: 'recordStatus',
                status: event.data,
                ownedByCurrentPlan: this.lastRecordedPanelId === panelId,
              });
              return;
            }

            post({ type: 'sse', eventType: event.type, data: event.data });
            if (event.type === 'chat_completed') {
              this.replied.fire({
                document,
                text: String(event.data.text ?? ''),
                isComplete: event.data.completed !== false,
              });
              const refreshed = await connectedClient.listSessions().catch(() => null);
              if (refreshed) {
                post({ type: 'sessionsUpdated', sessions: refreshed });
              }
            }
          },
          (err) => {
            // A stopped daemon has its own message.
            if (client === connectedClient && this.hooks.getDaemonClient() === connectedClient) {
              post({ type: 'daemonError', error: err.message });
            }
          },
        );
      } catch (err) {
        if (gen !== connectGeneration || this.daemonState.phase !== 'ready') {
          return;
        }
        client = undefined;
        post({ type: 'connection', step: 'failed', error: err instanceof Error ? err.message : String(err) });
      } finally {
        if (gen === connectGeneration) isConnecting = false;
      }
    };

    /** After a crash or a failed start, only an explicit retry starts JMeter again. */
    const needsExplicitStart = () => ['failed', 'stopped', 'needsRuntime'].includes(this.daemonState.phase);

    const ensureConnectedClient = async (): Promise<DaemonClient | undefined> => {
      if (needsExplicitStart()) return undefined;
      const currentGlobal = this.hooks.getDaemonClient();
      if (!client || (currentGlobal && client !== currentGlobal) || !currentGlobal) {
        await connectAndLoad();
      }
      return client;
    };

    this.reconnectCallbacks.set(webviewPanel, async () => {
      // JMeter may have stopped again while an earlier panel was reconnecting.
      if (!needsExplicitStart()) await connectAndLoad();
    });
    this.connectIfNeededCallbacks.set(webviewPanel, async () => {
      if (this.daemonState.phase !== 'ready') return;
      if (isWebviewReady && !isConnecting && (!client || client !== this.hooks.getDaemonClient())) await connectAndLoad();
    });

    const postProblems = () => post({ type: 'jmxProblems', problems: this.problemSource?.problemsFor(document) ?? [] });
    const problemListener = this.problemSource?.onDidChangeProblems((changed) => {
      if (changed.uri.toString() === document.uri.toString()) postProblems();
    });

    const docListener = vscode.workspace.onDidChangeTextDocument(async (event) => {
      if (event.document.uri.toString() !== document.uri.toString()) {
        return;
      }
      if (applyingFromDaemon || !client) {
        return;
      }
      if (this.inFlightTurn && this.inFlightTurn.panelId !== panelId) {
        return;
      }
      if (this.activeRecordingPanelId !== null) {
        return;
      }
      const text = event.document.getText();
      if (!shouldSyncDocumentToDaemon(text, lastSyncedHash)) {
        return;
      }
      const textHash = hashJmx(text);
      lastSyncedHash = textHash;
      try {
        const activeClient = client;
        const plan = await reloadTracker.track(() =>
          activeClient.reloadPlan(text, document.uri.fsPath, event.document.isDirty),
        );
        post({ type: 'planUpdated', plan });
      } catch {
        // user may be mid-edit in raw XML view
        if (lastSyncedHash === textHash) lastSyncedHash = null;
      }
    });

    const saveListener = vscode.workspace.onDidSaveTextDocument(async (savedDoc) => {
      if (savedDoc.uri.toString() !== document.uri.toString() || !client) {
        return;
      }
      if (this.inFlightTurn && this.inFlightTurn.panelId !== panelId) {
        return;
      }
      if (this.activeRecordingPanelId !== null) {
        return;
      }
      const text = savedDoc.getText();
      if (!shouldSyncDocumentToDaemon(text, lastSyncedHash)) {
        return;
      }
      lastSyncedHash = hashJmx(text);
      try {
        const activeClient = client;
        const plan = await reloadTracker.track(() =>
          activeClient.reloadPlan(text, document.uri.fsPath, false),
        );
        post({ type: 'planUpdated', plan });
      } catch {
        // ignore transient errors if XML is invalid
      }
    });

    const viewStateListener = webviewPanel.onDidChangeViewState(async (e) => {
      if (!e.webviewPanel.visible) {
        post({ type: 'viewHidden' });
      }
      if (!e.webviewPanel.active) {
        return;
      }
      const currentGlobal = this.hooks.getDaemonClient();
      if (!client || client !== currentGlobal) {
        if (!isWebviewReady || isConnecting || needsExplicitStart()) return;
        await connectAndLoad();
        return;
      }
      if (this.inFlightTurn && this.inFlightTurn.panelId !== panelId) {
        return;
      }
      if (this.activeRecordingPanelId !== null && this.activeRecordingPanelId !== panelId) {
        return;
      }
      try {
        await ensureDocumentActiveOnDaemon(client);
        await ensureSessionActiveOnDaemon(client);
      } catch {
        if (!needsExplicitStart()) await connectAndLoad();
      }
    });

    const msgListener = webviewPanel.webview.onDidReceiveMessage(async (msg: WebviewMessage) => {
      try {
        switch (msg.type) {
          case 'ready':
            post({
              type: 'uiState',
              composerHeight:
                this.context.globalState.get<number | null>(COMPOSER_HEIGHT_STATE_KEY) ?? null,
              peek: this.peekStates.get(document.uri.toString()) ?? null,
              fileName: path.basename(document.uri.path),
            });
            post({ type: 'daemonState', state: this.daemonState });
            postProblems();
            isWebviewReady = true;
            if (!needsExplicitStart()) await connectAndLoad();
            break;
          case 'fixProblem':
            await vscode.commands.executeCommand('featherWand.fixWithAi', document.uri, Number(msg.start));
            break;
          case 'chatReady': {
            planPanel.ready = true;
            const queued = this.queuedFixes.get(planKey);
            this.queuedFixes.delete(planKey);
            if (queued) post({ type: 'sendFix', ...queued });
            break;
          }
          case 'recheckRuntime':
            await connectAndLoad();
            break;
          case 'setComposerHeight':
            if (
              msg.height === null ||
              (typeof msg.height === 'number' && Number.isFinite(msg.height))
            ) {
              await this.context.globalState.update(COMPOSER_HEIGHT_STATE_KEY, msg.height);
            }
            break;
          case 'setPeekState':
            this.peekStates.set(document.uri.toString(), msg.state);
            break;
          case 'searchPlan': {
            const query = String(msg.query ?? '');
            // Search refines what the panel already shows, so a failure keeps the local matches.
            const result = await client?.searchPlan(query).catch(() => null);
            if (result) post({ type: 'planSearchResult', result });
            break;
          }
          case 'toggleElement': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) break;
            if (!hasBalancedTags(document.getText())) {
              throw new Error('The JMX text has unmatched or incomplete tags. Fix it before changing elements here.');
            }
            await ensureDocumentActiveOnDaemon(activeClient);
            if (hashJmx(document.getText()) !== lastSyncedHash) {
              // The change below rewrites the whole document, so text the daemon has not loaded would be lost.
              post({ type: 'planUpdated', plan: await loadDocumentIntoDaemon(activeClient) });
            }
            const enabled = Boolean(msg.enabled);
            const plan = await activeClient.setElementEnabled(String(msg.id ?? ''), enabled);
            post({ type: 'planUpdated', plan });
            vscode.window.setStatusBarMessage(
              `Feather Wand: ${enabled ? 'Enabled' : 'Disabled'} ${String(msg.name || 'element')}.`,
              3000,
            );
            break;
          }
          case 'editElement': {
            const elementPath = Array.isArray(msg.path) ? msg.path.map(Number) : [];
            const range = locateElement(document.getText(), elementPath, String(msg.name ?? ''));
            const openEditor = vscode.window.visibleTextEditors.find(
              (editor) => editor.document.uri.toString() === document.uri.toString(),
            );
            const editor = await vscode.window.showTextDocument(document, {
              viewColumn: openEditor?.viewColumn ?? vscode.ViewColumn.Beside,
              preview: false,
            });
            if (range) {
              const start = document.positionAt(range.start);
              const selection = new vscode.Selection(start, document.positionAt(range.end));
              editor.selection = selection;
              editor.revealRange(selection, vscode.TextEditorRevealType.InCenter);
            } else {
              vscode.window.setStatusBarMessage('Feather Wand: Element not found in the JMX text.', 4000);
            }
            break;
          }
          case 'openRawXml':
            await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
            break;
          case 'copyMcpConfig':
            await this.hooks.copyMcpConfig();
            break;
          case 'runtimeBootstrap': {
            const updated = await this.hooks.setUpRuntime().catch(() => null);
            if (updated?.ready) {
              await this.reconnectAll();
            }
            break;
          }
          case 'cancelSetup':
            this.hooks.cancelSetup();
            break;
          case 'restartDaemon':
            await this.hooks.restartDaemon();
            break;
          case 'showLog':
            this.hooks.showLog();
            break;
          case 'runtimeSelectJava':
            post({ type: 'runtimeStatus', runtime: await this.hooks.selectJava() });
            break;
          case 'runtimeSelectJMeterHome': {
            const updated = await this.hooks.selectJMeterHome();
            post({ type: 'runtimeStatus', runtime: updated });
            break;
          }
          case 'runtimeSelectJar': {
            const updated = await this.hooks.selectDaemonJar();
            post({ type: 'runtimeStatus', runtime: updated });
            break;
          }
          case 'savePlan': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            await ensureDocumentActiveOnDaemon(activeClient);
            if (document.isDirty) {
              await document.save();
            }
            const saved = await activeClient.savePlan(document.uri.fsPath);
            if (saved.xml) {
              lastSyncedHash = hashJmx(saved.xml);
            }
            post({ type: 'planUpdated', plan: saved });
            vscode.window.setStatusBarMessage('Feather Wand: Test plan saved.', 3000);
            break;
          }
          case 'runSmoke': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            await ensureDocumentActiveOnDaemon(activeClient);
            post({ type: 'smokeRunning', running: true });
            try {
              const res = await activeClient.runSmoke(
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
            const elementId = String(msg.id ?? '').trim();
            if (!elementId) {
              break;
            }
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            await ensureDocumentActiveOnDaemon(activeClient);
            // The element can disappear between the click and this request while the agent edits the plan.
            const details = await activeClient.getElement(elementId).catch(() => null);
            if (details) post({ type: 'elementDetails', details });
            break;
          }
          case 'editGroovyScript': {
            const elementId = String(msg.id ?? '');
            const lang = String(msg.language ?? 'groovy');
            const uri = GroovyScriptProvider.uriFor(elementId, lang, document.uri.fsPath);
            const doc = await vscode.workspace.openTextDocument(uri);
            await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false });
            break;
          }
          case 'runPreflight': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            await ensureDocumentActiveOnDaemon(activeClient);
            const result = await activeClient.getPreflight();
            post({ type: 'preflightResult', findings: result.findings });
            break;
          }
          case 'pickAttachment': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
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
              const added = await activeClient.addAttachment(path.basename(uri.fsPath), content, 'smart');
              post({ type: 'attachmentAdded', attachment: added });
            }
            break;
          }
          case 'removeAttachment': {
            const activeClient = await ensureConnectedClient();
            if (activeClient) {
              await activeClient.removeAttachment(String(msg.id ?? ''));
            }
            break;
          }
          case 'sendMessage': {
            if (this.inFlightTurn && this.inFlightTurn.panelId !== panelId) {
              throw new Error('Another Feather Wand chat turn is still running. Wait for it to finish or stop it first.');
            }
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const hasOpenFix = msg.mode === 'chat' && Boolean(this.problemSource?.followUpNote(document));
            // A fix is about text JMeter may not be able to load, so it carries its own context.
            await ensureDocumentActiveOnDaemon(activeClient).catch((err: unknown) => {
              if (!msg.isFix && !hasOpenFix) throw err;
            });
            await ensureSessionActiveOnDaemon(activeClient);
            const note = msg.mode === 'chat' && !msg.isFix ? (this.problemSource?.followUpNote(document) ?? '') : '';
            const started = await activeClient.sendMessage({
              message: `${String(msg.message ?? '')}${note}`,
              model: String(msg.model ?? ''),
              mode: msg.mode === 'chat' ? 'chat' : 'agent',
              reviewMode: (msg.reviewMode as 'review' | 'auto-edits' | 'full-auto') ?? 'review',
              attachmentIds: Array.isArray(msg.attachmentIds) ? msg.attachmentIds.map(String) : [],
            });
            panelSessionId = started.sessionId;
            this.inFlightTurn = { turnId: started.turnId, sessionId: started.sessionId, panelId };
            break;
          }
          case 'stopChat': {
            const activeClient = await ensureConnectedClient();
            await activeClient?.stopChat();
            if (this.inFlightTurn?.panelId === panelId) {
              this.inFlightTurn = null;
            }
            break;
          }
          case 'decideReview': {
            const activeClient = await ensureConnectedClient();
            await activeClient?.decideReview(
              String(msg.proposalId ?? ''),
              Array.isArray(msg.selectedIds) ? msg.selectedIds.map(String) : [],
              Boolean(msg.acceptForRun),
              Boolean(msg.reject),
            );
            break;
          }
          case 'undoReview': {
            const activeClient = await ensureConnectedClient();
            await activeClient?.undoReview(String(msg.proposalId ?? ''));
            break;
          }
          case 'answerQuestion': {
            const activeClient = await ensureConnectedClient();
            await activeClient?.answerQuestion(
              String(msg.questionId ?? ''),
              (msg.answers as Array<{ selected: string[]; text: string; skipped: boolean }>) ?? [],
              Boolean(msg.cancelled),
            );
            break;
          }
          case 'decideConfirm': {
            const activeClient = await ensureConnectedClient();
            await activeClient?.decideConfirmation(String(msg.confirmId ?? ''), Boolean(msg.allow));
            break;
          }
          case 'newSession': {
            if (this.inFlightTurn && this.inFlightTurn.panelId !== panelId) {
              throw new Error('Another Feather Wand chat turn is still running. Wait for it to finish or stop it first.');
            }
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const created = await activeClient.newSession();
            panelSessionId = created.sessionId;
            const sessions = await activeClient.listSessions();
            post({ type: 'sessionReset', sessions });
            break;
          }
          case 'loadSession': {
            if (this.inFlightTurn && this.inFlightTurn.panelId !== panelId) {
              throw new Error('Another Feather Wand chat turn is still running. Wait for it to finish or stop it first.');
            }
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const loaded = await activeClient.loadSession(String(msg.id ?? ''));
            panelSessionId = loaded.id;
            post({ type: 'sessionLoaded', session: loaded });
            break;
          }
          case 'sessionAction': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            await activeClient.sessionAction(
              String(msg.id ?? ''),
              String(msg.action ?? ''),
              msg.value ? String(msg.value) : undefined,
            );
            const sessions = await activeClient.listSessions();
            post({ type: 'sessionsUpdated', sessions });
            break;
          }
          case 'pasteImage': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const added = await activeClient.addImageAttachment(
              String(msg.fileName ?? 'pasted-image.png'),
              String(msg.mimeType ?? 'image/png'),
              String(msg.base64 ?? ''),
            );
            post({ type: 'attachmentAdded', attachment: added });
            break;
          }
          case 'exportSession': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const targetId = String(msg.id ?? panelSessionId ?? '');
            if (!targetId) {
              throw new Error('No conversation to export yet.');
            }
            const fmt = msg.format === 'html' ? 'html' : 'md';
            const exported = await activeClient.exportSession(targetId, fmt);
            const defaultDir = path.dirname(document.uri.fsPath);
            const savedUri = await vscode.window.showSaveDialog({
              defaultUri: vscode.Uri.file(path.join(defaultDir, exported.fileName)),
              filters: fmt === 'html' ? { HTML: ['html'] } : { Markdown: ['md'] },
            });
            if (savedUri) {
              await fs.promises.writeFile(savedUri.fsPath, exported.content, 'utf8');
              vscode.window.setStatusBarMessage(`Feather Wand: Exported ${path.basename(savedUri.fsPath)}`, 3000);
            }
            break;
          }
          case 'getSpend': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const spend = await activeClient.getSpend();
            post({ type: 'spendUpdated', spend });
            break;
          }
          case 'saveSpendLimits': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const spend = await activeClient.saveSpendLimits({
              conversation: Number(msg.conversation ?? 0),
              day: Number(msg.day ?? 0),
              month: Number(msg.month ?? 0),
            });
            post({ type: 'spendUpdated', spend });
            break;
          }
          case 'calculateWorkload': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const result = await activeClient.calculateWorkload(String(msg.query ?? ''));
            post({ type: 'workloadResult', result });
            break;
          }
          case 'scanCorrelation': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            await ensureDocumentActiveOnDaemon(activeClient);
            const result = await activeClient.scanCorrelation();
            this.lastCorrelationScanPanelId = panelId;
            this.lastCorrelationScanId = result.scanId ?? null;
            post({ type: 'correlationCandidates', candidates: result.candidates });
            break;
          }
          case 'applyCorrelation': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            if (this.lastCorrelationScanPanelId !== panelId) {
              post({
                type: 'toastError',
                error: 'Correlation scan results are stale or belong to another plan. Please click Scan plan again.',
              });
              break;
            }
            await ensureDocumentActiveOnDaemon(activeClient);
            const indices = Array.isArray(msg.indices) ? msg.indices.map(Number) : [];
            const result = await activeClient.applyCorrelation(indices, this.lastCorrelationScanId ?? undefined);
            this.lastCorrelationScanPanelId = null;
            this.lastCorrelationScanId = null;
            post({ type: 'correlationApplied', applied: result.applied });
            break;
          }
          case 'getRecordStatus': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const status = await activeClient.getRecordStatus();
            if (!status.active) {
              this.activeRecordingPanelId = null;
            }
            post({
              type: 'recordStatus',
              status,
              ownedByCurrentPlan: this.lastRecordedPanelId === panelId,
            });
            break;
          }
          case 'startRecording': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            if (this.activeRecordingPanelId !== null && this.activeRecordingPanelId !== panelId) {
              throw new Error('Another test plan already has an active recording. Stop it first.');
            }
            await ensureDocumentActiveOnDaemon(activeClient);
            const status = await activeClient.startRecording({
              mode: msg.mode === 'ai' ? 'ai' : 'manual',
              baseUri: typeof msg.baseUri === 'string' ? msg.baseUri : undefined,
              port: typeof msg.port === 'number' ? msg.port : undefined,
              restrictToBaseHost: Boolean(msg.restrictToBaseHost),
              includePatterns: Array.isArray(msg.includePatterns) ? msg.includePatterns.map(String) : undefined,
              prompt: typeof msg.prompt === 'string' ? msg.prompt : undefined,
              model: typeof msg.model === 'string' ? msg.model : undefined,
              browser: typeof msg.browser === 'string' ? msg.browser : undefined,
            });
            this.activeRecordingPanelId = status.active ? panelId : null;
            this.lastRecordedPanelId = panelId;
            post({ type: 'recordStatus', status, ownedByCurrentPlan: true });
            break;
          }
          case 'beginRecordStep': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const status = await activeClient.beginRecordStep(String(msg.name ?? ''));
            post({
              type: 'recordStatus',
              status,
              ownedByCurrentPlan: this.lastRecordedPanelId === panelId,
            });
            break;
          }
          case 'stopRecording': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const status = await activeClient.stopRecording();
            if (!status.active) {
              this.activeRecordingPanelId = null;
            }
            post({
              type: 'recordStatus',
              status,
              ownedByCurrentPlan: this.lastRecordedPanelId === panelId,
            });
            break;
          }
          case 'listConnectors': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) break;
            const connectors = await activeClient.listConnectors();
            post({ type: 'connectorsUpdated', connectors });
            break;
          }
          case 'testConnector': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              post({
                type: 'connectorTestResult',
                result: { ok: false, error: 'Daemon is not connected.', tools: [] },
              });
              break;
            }
            try {
              const result = await activeClient.testConnector({
                id: String(msg.id ?? ''),
                name: String(msg.name ?? ''),
                command: String(msg.command ?? ''),
                enabled: Boolean(msg.enabled ?? true),
                environment: (msg.environment as Record<string, string>) ?? {},
              });
              post({ type: 'connectorTestResult', result });
            } catch (err) {
              post({
                type: 'connectorTestResult',
                result: {
                  ok: false,
                  error: err instanceof Error ? err.message : String(err),
                  tools: [],
                },
              });
            }
            break;
          }
          case 'saveConnector': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              post({ type: 'connectorSaveError', error: 'Daemon is not connected.' });
              break;
            }
            try {
              const payload: Parameters<typeof activeClient.saveConnector>[0] = {
                id: String(msg.id ?? ''),
                name: String(msg.name ?? ''),
                command: String(msg.command ?? ''),
                enabled: Boolean(msg.enabled ?? true),
                environment: (msg.environment as Record<string, string>) ?? {},
                create: Boolean(msg.create),
              };
              if (Object.prototype.hasOwnProperty.call(msg, 'allowedTools')) {
                if (msg.allowedTools === null) {
                  payload.allowedTools = null;
                } else if (Array.isArray(msg.allowedTools)) {
                  payload.allowedTools = msg.allowedTools.map((tool) => String(tool));
                }
              }
              const connectors = await activeClient.saveConnector(payload);
              post({ type: 'connectorsUpdated', connectors });
            } catch (err) {
              post({
                type: 'connectorSaveError',
                error: err instanceof Error ? err.message : String(err),
              });
            }
            break;
          }
          case 'removeConnector': {
            const id = String(msg.id ?? '');
            const name = String(msg.name || id);
            const confirmation = await vscode.window.showWarningMessage(
              `Remove the ${name} connector?`,
              { modal: true, detail: 'Its saved credentials are deleted.' },
              'Remove',
            );
            if (confirmation !== 'Remove') break;
            const activeClient = await ensureConnectedClient();
            if (!activeClient) break;
            const connectors = await activeClient.removeConnector(id);
            post({ type: 'connectorsUpdated', connectors });
            break;
          }
          case 'getSettings': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) break;
            const settings = await activeClient.getSettings();
            post({ type: 'settingsUpdated', settings });
            break;
          }
          case 'saveSettings': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) break;
            const settings = await activeClient.saveSettings(
              (msg.patch as Record<string, unknown>) ?? {},
            );
            post({ type: 'settingsUpdated', settings });
            break;
          }
          case 'getQuickReplies': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) break;
            const qr = await activeClient.getQuickReplies();
            post({ type: 'quickRepliesUpdated', quickReplies: qr });
            break;
          }
          case 'saveQuickReplies': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) break;
            const qr = await activeClient.saveQuickReplies({
              replies: (msg.replies as Array<{ symbol: string; label: string; message: string }>) ?? [],
              sendImmediately: Boolean(msg.sendImmediately ?? true),
            });
            post({ type: 'quickRepliesUpdated', quickReplies: qr });
            break;
          }
          case 'savePrompt': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              post({ type: 'promptSaveError', error: 'Daemon is not connected.' });
              break;
            }
            try {
              const res = await activeClient.savePrompt({
                name: String(msg.name ?? ''),
                body: String(msg.body ?? ''),
                originalName: typeof msg.originalName === 'string' ? msg.originalName : undefined,
              });
              post({ type: 'promptsUpdated', prompts: res.prompts });
            } catch (err) {
              post({
                type: 'promptSaveError',
                error: err instanceof Error ? err.message : String(err),
              });
            }
            break;
          }
          case 'deletePrompt': {
            const name = String(msg.name ?? '');
            const confirmation = await vscode.window.showWarningMessage(
              `Delete the prompt "${name}"?`,
              { modal: true },
              'Delete',
            );
            if (confirmation !== 'Delete') break;
            const activeClient = await ensureConnectedClient();
            if (!activeClient) break;
            const res = await activeClient.deletePrompt(name);
            post({ type: 'promptsUpdated', prompts: res.prompts });
            break;
          }
          case 'refreshModels': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const models = await activeClient.listModels(true);
            post({ type: 'modelsUpdated', models });
            break;
          }
          case 'togglePin': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            await activeClient.togglePin(String(msg.id ?? ''));
            const models = await activeClient.listModels(false);
            post({ type: 'modelsUpdated', models });
            break;
          }
          case 'updateReasoning': {
            const activeClient = await ensureConnectedClient();
            await activeClient?.updateReasoning(Boolean(msg.enabled), String(msg.effort ?? 'medium'));
            break;
          }
          case 'testProvider': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const result = await activeClient.testProvider({
              id: String(msg.id ?? ''),
              apiKey: msg.apiKey ? String(msg.apiKey) : undefined,
              baseUrl: msg.baseUrl ? String(msg.baseUrl) : undefined,
              port: msg.port ? Number(msg.port) : undefined,
            });
            post({ type: 'providerTestResult', result });
            break;
          }
          case 'saveProvider': {
            const activeClient = await ensureConnectedClient();
            if (!activeClient) {
              break;
            }
            const models = await activeClient.saveProvider({
              id: String(msg.id ?? ''),
              apiKey: msg.apiKey ? String(msg.apiKey) : undefined,
              baseUrl: msg.baseUrl ? String(msg.baseUrl) : undefined,
              extraHeaders: msg.extraHeaders ? String(msg.extraHeaders) : undefined,
              models: msg.models ? String(msg.models) : undefined,
              port: msg.port ? Number(msg.port) : undefined,
            });
            const providers = await activeClient.listProviders();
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
      if (this.planPanels.get(planKey) === planPanel) {
        this.planPanels.delete(planKey);
        this.queuedFixes.delete(planKey);
      }
      this.reconnectCallbacks.delete(webviewPanel);
      this.connectIfNeededCallbacks.delete(webviewPanel);
      if (this.inFlightTurn?.panelId === panelId) {
        this.inFlightTurn = null;
      }
      unsubscribeSse?.();
      problemListener?.dispose();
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
