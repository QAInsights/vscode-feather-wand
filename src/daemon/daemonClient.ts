import * as http from 'node:http';
import type {
  DaemonHandshake,
  ElementDetails,
  LoadedSession,
  ModelsResponse,
  PlanSearchResult,
  PlanSnapshot,
  PromptItem,
  ProvidersResponse,
  QuickReplyItem,
  SessionsResponse,
  SmokeRunSnapshot,
} from './types';

export interface SseEvent {
  type: string;
  data: Record<string, unknown>;
}

/**
 * Authenticated loopback HTTP + SSE client talking to FeatherWandDaemonMain.
 * Kept strictly inside the Extension Host: the Bearer token never enters a Webview.
 */
export class DaemonClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private planLoads: Promise<unknown> = Promise.resolve();

  constructor(handshake: Pick<DaemonHandshake, 'url' | 'token'>) {
    this.baseUrl = handshake.url.replace(/\/+$/, '');
    this.token = handshake.token;
  }

  get mcpUrl(): string {
    return `${this.baseUrl}/mcp`;
  }

  get authToken(): string {
    return this.token;
  }

  /**
   * The daemon holds one plan and answers a load with whatever is loaded by then, so overlapping
   * loads could return each other's plan.
   */
  private loadPlan(load: () => Promise<PlanSnapshot>): Promise<PlanSnapshot> {
    const result = this.planLoads.then(load);
    this.planLoads = result.catch(() => undefined);
    return result;
  }

  async request<T>(method: string, route: string, body?: unknown): Promise<T> {
    const target = new URL(route, this.baseUrl);
    const payload = body === undefined ? undefined : JSON.stringify(body);
    return new Promise<T>((resolve, reject) => {
      const req = http.request(
        target,
        {
          method,
          headers: {
            Authorization: `Bearer ${this.token}`,
            ...(payload !== undefined
              ? {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(payload),
                }
              : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('error', reject);
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            const status = res.statusCode ?? 0;
            if (status < 200 || status >= 300) {
              try {
                const parsed = JSON.parse(text) as { error?: string };
                reject(new Error(parsed.error || `HTTP ${status}: ${text}`));
              } catch {
                reject(new Error(`HTTP ${status}: ${text}`));
              }
              return;
            }
            if (!text) {
              resolve(undefined as T);
              return;
            }
            try {
              resolve(JSON.parse(text) as T);
            } catch (err) {
              reject(err);
            }
          });
        },
      );
      req.on('error', reject);
      if (payload !== undefined) {
        req.write(payload);
      }
      req.end();
    });
  }

  subscribeEvents(onEvent: (event: SseEvent) => void, onError?: (err: Error) => void): () => void {
    let disposed = false;
    const target = new URL('/api/v1/events', this.baseUrl);
    const req = http.request(
      target,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: 'text/event-stream',
        },
      },
      (res) => {
        if ((res.statusCode ?? 0) >= 400) {
          onError?.(new Error(`SSE connection failed with HTTP ${res.statusCode}`));
          res.resume();
          return;
        }
        let buffer = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          const { events, rest } = consumeSseBuffer(buffer + chunk);
          buffer = rest;
          for (const event of events) {
            onEvent(event);
          }
        });
        res.on('end', () => {
          if (!disposed) {
            onError?.(new Error('SSE stream closed.'));
          }
        });
      },
    );
    req.on('error', (err) => {
      if (!disposed) {
        onError?.(err);
      }
    });
    req.end();

    return () => {
      disposed = true;
      req.destroy();
    };
  }

  health() {
    return this.request<{ ok: boolean; version: string; busy: boolean; running: boolean; mcpUrl: string; planPath: string | null }>(
      'GET',
      '/api/v1/health',
    );
  }

  getPlan(includeXml = false) {
    return this.request<PlanSnapshot>('GET', `/api/v1/plan${includeXml ? '?includeXml=true' : ''}`);
  }

  openPlan(filePath: string) {
    return this.loadPlan(() => this.request<PlanSnapshot>('POST', '/api/v1/plan/open', { path: filePath }));
  }

  reloadPlan(xml: string, filePath?: string, dirty = true) {
    return this.loadPlan(() => this.request<PlanSnapshot>('POST', '/api/v1/plan/reload', { xml, path: filePath, dirty }));
  }

  savePlan(filePath?: string) {
    return this.request<PlanSnapshot>('POST', '/api/v1/plan/save', { path: filePath });
  }

  newPlan() {
    return this.loadPlan(() => this.request<PlanSnapshot>('POST', '/api/v1/plan/new', {}));
  }

  getElement(id: string) {
    return this.request<ElementDetails>('GET', `/api/v1/plan/element?id=${encodeURIComponent(id)}`);
  }

  searchPlan(query: string) {
    return this.request<PlanSearchResult>('GET', `/api/v1/plan/search?q=${encodeURIComponent(query)}`);
  }

  setElementEnabled(id: string, enabled: boolean) {
    return this.request<PlanSnapshot>('POST', '/api/v1/plan/element/enabled', { id, enabled });
  }

  setElementScript(id: string, script: string) {
    return this.request<PlanSnapshot>('POST', '/api/v1/plan/element/script', { id, script });
  }

  runSmoke(threads = 1, loops = 1, timeoutSeconds = 60) {
    return this.request<{
      totalSamples: number;
      passed: number;
      failed: number;
      timedOut: boolean;
      elapsedMs: number;
      smokeRun?: SmokeRunSnapshot;
    }>('POST', '/api/v1/plan/smoke', { threads, loops, timeoutSeconds });
  }

  stopRun(force = true) {
    return this.request<{ stopped: boolean }>('POST', '/api/v1/plan/stop', { force });
  }

  getPreflight() {
    return this.request<{ findings: Array<{ severity: string; title: string; detail: string; elementPath: string }> }>(
      'GET',
      '/api/v1/plan/preflight',
    );
  }

  listModels(refresh = false) {
    return this.request<ModelsResponse>('GET', `/api/v1/models${refresh ? '?refresh=true' : ''}`);
  }

  togglePin(id: string) {
    return this.request<{ pinned: boolean }>('POST', '/api/v1/models/pin', { id });
  }

  updateReasoning(enabled: boolean, effort: string) {
    return this.request<{ enabled: boolean; effort: string }>('POST', '/api/v1/reasoning', { enabled, effort });
  }

  listProviders() {
    return this.request<ProvidersResponse>('GET', '/api/v1/providers');
  }

  testProvider(payload: { id: string; apiKey?: string; baseUrl?: string; port?: number }) {
    return this.request<{ ok: boolean; outcome: string; modelCount: number; reason: string }>(
      'POST',
      '/api/v1/providers/test',
      payload,
    );
  }

  saveProvider(payload: {
    id: string;
    apiKey?: string;
    baseUrl?: string;
    extraHeaders?: string;
    models?: string;
    port?: number;
  }) {
    return this.request<ModelsResponse & { saved: boolean }>('POST', '/api/v1/providers/save', payload);
  }

  listSessions() {
    return this.request<SessionsResponse>('GET', '/api/v1/sessions');
  }

  loadSession(id: string) {
    return this.request<LoadedSession>('GET', `/api/v1/sessions/${encodeURIComponent(id)}`);
  }

  newSession() {
    return this.request<{ sessionId: string }>('POST', '/api/v1/sessions/new', {});
  }

  sessionAction(id: string, action: string, value?: string) {
    return this.request<{ ok: boolean }>('POST', `/api/v1/sessions/${encodeURIComponent(id)}/action`, { action, value });
  }

  addAttachment(fileName: string, content: string, mode: 'smart' | 'raw' = 'smart') {
    return this.request<{ id: string; fileName: string; size: number; mode: string; image?: boolean }>(
      'POST',
      '/api/v1/attachments',
      { fileName, content, mode },
    );
  }

  addImageAttachment(fileName: string, mimeType: string, base64: string) {
    return this.request<{ id: string; fileName: string; size: number; mode: string; image: boolean }>(
      'POST',
      '/api/v1/attachments',
      { image: true, fileName, mimeType, base64 },
    );
  }

  exportSession(id: string, format: 'md' | 'html' = 'md') {
    return this.request<{ id: string; format: string; fileName: string; content: string }>(
      'GET',
      `/api/v1/sessions/${encodeURIComponent(id)}/export?format=${encodeURIComponent(format)}`,
    );
  }

  getSpend() {
    return this.request<import('./types').SpendStatus>('GET', '/api/v1/spend');
  }

  saveSpendLimits(limits: { conversation?: number; day?: number; month?: number }) {
    return this.request<import('./types').SpendStatus>('POST', '/api/v1/spend', limits);
  }

  calculateWorkload(query: string) {
    return this.request<import('./types').WorkloadResult>('POST', '/api/v1/workload/calculate', { query });
  }

  scanCorrelation() {
    return this.request<{ scanId?: string; candidates: import('./types').CorrelationCandidateItem[] }>(
      'POST',
      '/api/v1/plan/correlate/scan',
      {},
    );
  }

  applyCorrelation(indices: number[], scanId?: string) {
    return this.request<{ applied: number }>('POST', '/api/v1/plan/correlate/apply', {
      indices,
      ...(scanId ? { scanId } : {}),
    });
  }

  getRecordStatus() {
    return this.request<import('./types').RecordStatus>('GET', '/api/v1/record/status');
  }

  startRecording(payload: {
    mode: 'manual' | 'ai';
    baseUri?: string;
    port?: number;
    restrictToBaseHost?: boolean;
    includePatterns?: string[];
    prompt?: string;
    model?: string;
    browser?: string;
  }) {
    return this.request<import('./types').RecordStatus>('POST', '/api/v1/record/start', payload);
  }

  beginRecordStep(name: string) {
    return this.request<import('./types').RecordStatus>('POST', '/api/v1/record/step', { name });
  }

  stopRecording() {
    return this.request<import('./types').RecordStatus>('POST', '/api/v1/record/stop', {});
  }

  removeAttachment(id: string) {
    return this.request<{ removed: boolean }>('DELETE', `/api/v1/attachments/${encodeURIComponent(id)}`);
  }

  sendMessage(payload: {
    message: string;
    model: string;
    mode: 'chat' | 'agent';
    reviewMode: 'review' | 'auto-edits' | 'full-auto';
    attachmentIds: string[];
  }) {
    return this.request<{ turnId: string; sessionId: string }>('POST', '/api/v1/chat/send', payload);
  }

  stopChat() {
    return this.request<{ stopped: boolean }>('POST', '/api/v1/chat/stop', {});
  }

  decideReview(proposalId: string, selectedIds: string[], acceptForRun: boolean, reject: boolean) {
    return this.request<{ ok: boolean }>('POST', `/api/v1/review/${encodeURIComponent(proposalId)}/decide`, {
      selectedIds,
      acceptForRun,
      reject,
    });
  }

  undoReview(proposalId: string) {
    return this.request<{ undone: boolean }>('POST', `/api/v1/review/${encodeURIComponent(proposalId)}/undo`, {});
  }

  answerQuestion(questionId: string, answers: Array<{ selected: string[]; text: string; skipped: boolean }>, cancelled = false) {
    return this.request<{ ok: boolean }>('POST', `/api/v1/question/${encodeURIComponent(questionId)}/answer`, {
      answers,
      cancelled,
    });
  }

  decideConfirmation(confirmId: string, allow: boolean) {
    return this.request<{ ok: boolean }>('POST', `/api/v1/confirm/${encodeURIComponent(confirmId)}/decide`, { allow });
  }

  getQuickReplies() {
    return this.request<import('./types').QuickRepliesResponse>('GET', '/api/v1/quick-replies');
  }

  saveQuickReplies(payload: {
    replies: Array<{ symbol: string; label: string; message: string }>;
    sendImmediately: boolean;
  }) {
    return this.request<import('./types').QuickRepliesResponse>('POST', '/api/v1/quick-replies', payload);
  }

  getPrompts() {
    return this.request<{ prompts: PromptItem[] }>('GET', '/api/v1/prompts');
  }

  savePrompt(payload: { name: string; body: string; originalName?: string }) {
    return this.request<{ prompts: PromptItem[] }>('POST', '/api/v1/prompts', payload);
  }

  deletePrompt(name: string) {
    return this.request<{ prompts: PromptItem[] }>(
      'DELETE',
      `/api/v1/prompts/${encodeURIComponent(name)}`,
    );
  }

  getSettings() {
    return this.request<import('./types').FeatherWandSettings>('GET', '/api/v1/settings');
  }

  saveSettings(payload: Partial<import('./types').FeatherWandSettings>) {
    return this.request<import('./types').FeatherWandSettings>('POST', '/api/v1/settings', payload);
  }

  listConnectors() {
    return this.request<import('./types').ConnectorsResponse>('GET', '/api/v1/connectors');
  }

  testConnector(payload: {
    id: string;
    name: string;
    command: string;
    enabled: boolean;
    environment: Record<string, string>;
  }) {
    return this.request<import('./types').ConnectorTestResult>('POST', '/api/v1/connectors/test', payload);
  }

  saveConnector(payload: {
    id: string;
    name: string;
    command: string;
    enabled: boolean;
    environment: Record<string, string>;
    allowedTools?: string[] | null;
    create?: boolean;
  }) {
    return this.request<import('./types').ConnectorsResponse>('POST', '/api/v1/connectors/save', payload);
  }

  removeConnector(id: string) {
    return this.request<import('./types').ConnectorsResponse>('DELETE', `/api/v1/connectors/${encodeURIComponent(id)}`);
  }

  mcpCall(method: string, params: Record<string, unknown> = {}, id = 1) {
    return this.request<{ jsonrpc: string; id: number; result?: unknown; error?: unknown }>('POST', '/mcp', {
      jsonrpc: '2.0',
      id,
      method,
      params,
    });
  }
}

export function consumeSseBuffer(buffer: string): { events: SseEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, '\n').replace(/\r(?=[^\n])/g, '\n');
  const events: SseEvent[] = [];
  let remaining = normalized;
  let boundary = remaining.indexOf('\n\n');
  while (boundary >= 0) {
    const rawBlock = remaining.slice(0, boundary);
    remaining = remaining.slice(boundary + 2);
    const event = parseSseBlock(rawBlock);
    if (event) {
      events.push(event);
    }
    boundary = remaining.indexOf('\n\n');
  }
  return { events, rest: remaining };
}

export function parseSseBlock(block: string): SseEvent | null {
  let type = 'message';
  const dataLines: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) {
      continue;
    }
    if (line.startsWith('event:')) {
      type = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim());
    }
  }
  if (dataLines.length === 0) {
    return null;
  }
  try {
    return { type, data: JSON.parse(dataLines.join('\n')) as Record<string, unknown> };
  } catch {
    return null;
  }
}
