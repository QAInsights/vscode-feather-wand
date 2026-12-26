import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConfirmRequest,
  ConnectorsResponse,
  ConnectorTestResult,
  CorrelationCandidateItem,
  ElementDetails,
  FeatherWandSettings,
  LoadedSession,
  ModelInfo,
  ModelsResponse,
  PlanNode,
  PlanSearchResult,
  PlanSnapshot,
  PromptItem,
  ProvidersResponse,
  QuestionRequest,
  QuickRepliesResponse,
  QuickReplyItem,
  RecordStatus,
  ReviewRequest,
  RuntimeStatus,
  SessionsResponse,
  SmokeRunSnapshot,
  SpendStatus,
  UsageSnapshot,
  WorkloadResult,
} from '../daemon/types';
import { createAutoBridge, type HostBridge, type HostMessage } from './bridge/hostBridge';
import { Composer } from './components/Composer';
import { CorrelationModal } from './components/CorrelationModal';
import { HeaderBar } from './components/HeaderBar';
import { ModelPickerModal } from './components/ModelPickerModal';
import { PlanPeekPanel, type PeekLayout } from './components/PlanPeekPanel';
import { RecordModal } from './components/RecordModal';
import { SessionSidebar } from './components/SessionSidebar';
import { ConnectorsSettings } from './components/settings/ConnectorsSettings';
import { GeneralSettings } from './components/settings/GeneralSettings';
import { JMeterSettings } from './components/settings/JMeterSettings';
import { PromptsSettings } from './components/settings/PromptsSettings';
import { ProvidersSettings } from './components/settings/ProvidersSettings';
import { QuickRepliesSettings } from './components/settings/QuickRepliesSettings';
import { SettingsView } from './components/settings/SettingsView';
import { SpendingSettings } from './components/settings/SpendingSettings';
import { SETTINGS_SECTIONS, type SettingsSection } from './components/settings/sections';
import { TranscriptView } from './components/TranscriptView';
import { WelcomeView } from './components/WelcomeView';
import { WorkloadDesignerModal } from './components/WorkloadDesignerModal';
import { CloseIcon } from './components/Icons';
import { clampComposerHeight } from './lib/composerHeight';
import { mentionedElements, mentionToken, peekRoots, type ElementMention } from './lib/planPeek';
import { usePeekActivity } from './lib/usePeekActivity';
import type { ProviderTestResult } from './lib/providerTestMessage';
import { setupPercent, SETUP_LABELS, type DaemonState } from '../daemon/daemonState';
import { StartupBanner } from './components/StartupBanner';
import { connectionStatus, startupView, type Connection, type StartupAction } from './lib/startupView';
import { useElapsed } from './lib/useElapsed';
import { appendQueuedMessage, type QueuedMessage } from './lib/queuedMessage';
import { panesForBreakpoint, togglePane } from './lib/responsivePanes';
import { replySource } from './lib/messageMeta';
import { splitNextSuggestions } from './lib/transcript';
import { buildElementNames } from './lib/toolLabels';
import { preflightSeverityLabel, preflightSummaryLabel } from './lib/preflight';
import type {
  ChatMode,
  PendingAttachment,
  PreflightFinding,
  ReviewMode,
  TranscriptEntry,
} from './webviewTypes';

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
type PreparedMessageOptions = Pick<QueuedMessage, 'mode' | 'reviewMode' | 'model'> & {
  mentions?: ElementMention[];
  isFix?: boolean;
};

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia(query);
    const update = () => setMatches(mediaQuery.matches);
    update();
    mediaQuery.addEventListener('change', update);
    return () => mediaQuery.removeEventListener('change', update);
  }, [query]);

  return matches;
}

export interface AppProps {
  bridge?: HostBridge;
}

export const App: React.FC<AppProps> = ({ bridge }) => {
  const activeBridge = useMemo(() => bridge ?? createAutoBridge(), [bridge]);
  const isNarrow = useMediaQuery('(max-width: 900px)');

  const [initialBridgeState] = useState(() => activeBridge.getState?.());
  const initialComposerHeight = initialBridgeState?.composerHeight;
  const hasSavedComposerHeightRef = useRef(
    typeof initialComposerHeight === 'number' ||
      (initialComposerHeight === null &&
        Object.prototype.hasOwnProperty.call(initialBridgeState ?? {}, 'composerHeight')),
  );
  const [composerHeight, setComposerHeight] = useState<number | null>(() => {
    return typeof initialComposerHeight === 'number'
      ? clampComposerHeight(initialComposerHeight, window.innerHeight)
      : null;
  });
  const [sidebarOpen, setSidebarOpen] = useState(!isNarrow);
  const [peekOpen, setPeekOpen] = useState(!isNarrow);
  // Until the user chooses, the docked panel stays open and the narrow overlay closes after sending.
  const [peekPinChoice, setPeekPinChoice] = useState<boolean | null>(null);
  const peekPinned = peekPinChoice ?? !isNarrow;
  const [peekLayout, setPeekLayout] = useState<PeekLayout>({ width: null, detailsHeight: null });
  const [searchResult, setSearchResult] = useState<PlanSearchResult | null>(null);
  const { activeId: activityId, start: startActivity, finish: finishActivity } = usePeekActivity();
  const providerTestProviderIdRef = useRef<string | null>(null);

  const [version, setVersion] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [bannerError, setBannerError] = useState('');
  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);
  const runtimeReadyRef = useRef(false);
  const wasRuntimeReadyRef = useRef(false);
  const [plan, setPlan] = useState<PlanSnapshot | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [elementDetails, setElementDetails] = useState<ElementDetails | null>(null);

  const [modelsResponse, setModelsResponse] = useState<ModelsResponse | null>(null);
  const [selectedModelId, setSelectedModelId] = useState('free:feather-wand');
  const [thinkingEnabled, setThinkingEnabled] = useState(false);
  const [thinkingEffort, setThinkingEffort] = useState('medium');

  const [providersResponse, setProvidersResponse] = useState<ProvidersResponse | null>(null);
  const [providerTestResult, setProviderTestResult] = useState<{
    providerId: string;
    result: ProviderTestResult;
  } | null>(null);
  const [providerTesting, setProviderTesting] = useState(false);
  const [sessions, setSessions] = useState<SessionsResponse | null>(null);
  const [quickReplies, setQuickReplies] = useState<QuickReplyItem[]>([]);
  const [quickRepliesData, setQuickRepliesData] = useState<QuickRepliesResponse | null>(null);
  const [quickRepliesSendImmediately, setQuickRepliesSendImmediately] = useState(true);
  const [prompts, setPrompts] = useState<PromptItem[]>([]);
  const [externalDraft, setExternalDraft] = useState<{
    id: number;
    text: string;
    inline?: boolean;
    focus?: boolean;
  } | null>(null);
  const mentionsRef = useRef<ElementMention[]>([]);
  const [composerEmpty, setComposerEmpty] = useState(true);

  const [mode, setMode] = useState<ChatMode>('chat');
  const [reviewMode, setReviewMode] = useState<ReviewMode>('review');
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [queuedMessage, setQueuedMessage] = useState<QueuedMessage | null>(null);
  const [restoreDraft, setRestoreDraft] = useState<{ text: string; nonce: number } | null>(null);
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [smokeRunning, setSmokeRunning] = useState(false);
  const [preflightFindings, setPreflightFindings] = useState<PreflightFinding[] | null>(null);
  const [preflightRunning, setPreflightRunning] = useState(false);

  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);

  const [connectorsData, setConnectorsData] = useState<ConnectorsResponse | null>(null);
  const [connectorTestResult, setConnectorTestResult] = useState<ConnectorTestResult | null>(null);
  const [connectorTesting, setConnectorTesting] = useState(false);
  const [connectorSaveError, setConnectorSaveError] = useState<string | null>(null);

  const [settingsData, setSettingsData] = useState<FeatherWandSettings | null>(null);
  const settingsDataRef = useRef<FeatherWandSettings | null>(null);
  settingsDataRef.current = settingsData;

  const [quickRepliesLoading, setQuickRepliesLoading] = useState(false);
  const [promptInitialDraft, setPromptInitialDraft] = useState<{ name: string; body: string } | null>(null);
  const [promptSaveError, setPromptSaveError] = useState<string | null>(null);
  const [promptSaveVersion, setPromptSaveVersion] = useState(0);

  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [recordStatus, setRecordStatus] = useState<RecordStatus | null>(null);
  const [recordOwnedByPlan, setRecordOwnedByPlan] = useState(false);

  const [workloadModalOpen, setWorkloadModalOpen] = useState(false);
  const [workloadResult, setWorkloadResult] = useState<WorkloadResult | null>(null);
  const [workloadCalculating, setWorkloadCalculating] = useState(false);

  const [correlationModalOpen, setCorrelationModalOpen] = useState(false);
  const [correlationCandidates, setCorrelationCandidates] = useState<CorrelationCandidateItem[]>([]);
  const [correlationScanning, setCorrelationScanning] = useState(false);
  const [correlationApplied, setCorrelationApplied] = useState<number | null>(null);

  const [spendStatus, setSpendStatus] = useState<SpendStatus | null>(null);

  const [daemon, setDaemon] = useState<DaemonState | null>(null);
  const [connection, setConnection] = useState<Connection>({ step: 'daemon' });
  const [fileName, setFileName] = useState('the test plan');
  // Steps show only when this view has seen JMeter start, not each time a plan opens.
  const [sawStart, setSawStart] = useState(false);
  const status = daemon ? connectionStatus(daemon, connection) : 'starting';
  const { elapsedMs, setElapsed } = useElapsed(status === 'starting');
  const statusRef = useRef(status);
  statusRef.current = status;

  const post = useCallback(
    (msg: HostMessage) => {
      activeBridge.postMessage(msg);
    },
    [activeBridge],
  );

  const loadSettingsSection = useCallback(
    (section: SettingsSection) => {
      switch (section) {
        case 'connectors':
          setConnectorTestResult(null);
          setConnectorSaveError(null);
          post({ type: 'listConnectors' });
          break;
        case 'general':
          post({ type: 'getSettings' });
          break;
        case 'quickReplies':
          setQuickRepliesLoading(true);
          post({ type: 'getQuickReplies' });
          break;
        case 'spending':
          post({ type: 'getSpend' });
          break;
      }
    },
    [post],
  );

  const openSettings = useCallback(
    (section: SettingsSection, opts?: { promptDraft?: { name: string; body: string } }) => {
      setSettingsSection(section);
      switch (section) {
        case 'providers':
          setProviderTestResult(null);
          break;
        case 'quickReplies':
          setQuickRepliesLoading(false);
          break;
        case 'prompts':
          setPromptInitialDraft(opts?.promptDraft ?? null);
          setPromptSaveError(null);
          break;
        case 'connectors':
        case 'general':
        case 'spending':
        case 'jmeter':
          break;
      }

      const sectionNeedsRuntime = SETTINGS_SECTIONS.find((entry) => entry.id === section)!.needsRuntime;
      if (!sectionNeedsRuntime || runtimeReadyRef.current) {
        loadSettingsSection(section);
      }
    },
    [loadSettingsSection],
  );

  const closeSettings = useCallback(() => {
    setSettingsSection(null);
    setPromptInitialDraft(null);
    setPromptSaveError(null);
    setQuickRepliesLoading(false);
    setConnectorSaveError(null);
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('.fw-textarea')?.focus();
    });
  }, []);

  const selectedModel = useMemo(
    () => modelsResponse?.models.find((m) => m.id === selectedModelId) ?? null,
    [modelsResponse, selectedModelId],
  );

  const planNames = useMemo(() => {
    return buildElementNames(plan?.root);
  }, [plan]);
  const planNameHistoryRef = useRef(new Map<string, string>());
  const planNameScopeRef = useRef<{
    planPath: string | null;
    sessionId: string | null;
  } | null>(null);
  const planNameScope = {
    planPath: plan?.planPath ?? null,
    sessionId: sessions?.activeSessionId ?? null,
  };
  const previousPlanNameScope = planNameScopeRef.current;
  if (
    previousPlanNameScope &&
    (previousPlanNameScope.planPath !== planNameScope.planPath ||
      previousPlanNameScope.sessionId !== planNameScope.sessionId)
  ) {
    planNameHistoryRef.current.clear();
  }
  planNameScopeRef.current = planNameScope;
  const planNamesRef = useRef(planNames);
  planNamesRef.current = planNames;
  planNames.forEach((name, id) => planNameHistoryRef.current.set(id, name));
  const resolveElementName = useCallback(
    (id: string) => planNameHistoryRef.current.get(id),
    [],
  );

  const lastSuggestion = useMemo(() => {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].role === 'assistant' && !entries[i].streaming) {
        return entries[i].suggestions?.[0] ?? '';
      }
    }
    return '';
  }, [entries]);

  const peekPinnedRef = useRef(peekPinned);
  peekPinnedRef.current = peekPinned;
  const elementDetailsRef = useRef<ElementDetails | null>(null);
  elementDetailsRef.current = elementDetails;
  const planRef = useRef<PlanSnapshot | null>(null);
  planRef.current = plan;
  const modeRef = useRef<ChatMode>(mode);
  modeRef.current = mode;
  const reviewModeRef = useRef<ReviewMode>(reviewMode);
  reviewModeRef.current = reviewMode;
  const [jmxProblems, setJmxProblems] = useState<{ message: string; line: number; start: number }[]>([]);
  const selectedModelIdRef = useRef(selectedModelId);
  selectedModelIdRef.current = selectedModelId;
  const queuedMessageRef = useRef<QueuedMessage | null>(queuedMessage);
  queuedMessageRef.current = queuedMessage;
  const modelsRef = useRef<ModelInfo[]>([]);
  modelsRef.current = modelsResponse?.models ?? [];
  const sendPreparedRef = useRef<(text: string, expanded: string, options: PreparedMessageOptions) => void>(
    () => undefined,
  );
  const sendFixRef = useRef<(text: string, prompt: string) => void>(() => undefined);
  const restoreDraftNonceRef = useRef(0);

  useEffect(() => {
    const panes = panesForBreakpoint(isNarrow);
    setSidebarOpen(panes.sidebarOpen);
    setPeekOpen(panes.peekOpen);
  }, [isNarrow]);

  useEffect(() => {
    if (!isNarrow || (!sidebarOpen && !peekOpen)) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('[aria-modal="true"]')) return;
      setSidebarOpen(false);
      setPeekOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isNarrow, sidebarOpen, peekOpen]);

  const updateTurn = useCallback(
    (turnId: string | undefined, updater: (entry: TranscriptEntry) => TranscriptEntry) => {
      setEntries((prev) => {
        let idx = turnId
          ? prev.findIndex((e) => e.role === 'assistant' && e.turnId === turnId)
          : (() => {
              for (let i = prev.length - 1; i >= 0; i--) {
                if (prev[i].role === 'assistant') return i;
              }
              return -1;
            })();
        if (idx < 0 && turnId) {
          for (let i = prev.length - 1; i >= 0; i--) {
            if (prev[i].role === 'assistant' && prev[i].streaming && !prev[i].turnId) {
              idx = i;
              break;
            }
          }
        }
        if (idx >= 0) {
          const next = prev.slice();
          const current = turnId && !next[idx].turnId ? { ...next[idx], turnId } : next[idx];
          next[idx] = updater(current);
          return next;
        }
        const created: TranscriptEntry = {
          id: uid(),
          role: 'assistant',
          turnId,
          text: '',
          createdAt: Date.now(),
          source: replySource(selectedModelIdRef.current, modelsRef.current, modeRef.current),
          streaming: true,
        };
        return [...prev, updater(created)];
      });
    },
    [],
  );

  const flushQueuedMessage = useCallback(() => {
    const message = queuedMessageRef.current;
    if (!message) return;
    queuedMessageRef.current = null;
    setQueuedMessage(null);
    sendPreparedRef.current(message.text, message.expanded, message);
  }, []);

  const restoreQueuedMessage = useCallback((isEdit = false) => {
    const message = queuedMessageRef.current;
    if (!message || (statusRef.current === 'starting' && !isEdit)) return;
    queuedMessageRef.current = null;
    setQueuedMessage(null);
    mentionsRef.current.push(...message.mentions);
    setRestoreDraft({ text: message.text, nonce: ++restoreDraftNonceRef.current });
  }, []);

  const handleSse = useCallback(
    (eventType: string, data: Record<string, unknown>) => {
      const turnId = typeof data.turnId === 'string' ? data.turnId : undefined;
      switch (eventType) {
        case 'plan_changed':
          setPlan(data as unknown as PlanSnapshot);
          break;
        case 'record_state':
          setRecordStatus(data as unknown as RecordStatus);
          break;
        case 'record_progress': {
          const line = String(data.text ?? '');
          if (!line) break;
          setRecordStatus((prev) =>
            prev
              ? {
                  ...prev,
                  state: String(data.state ?? prev.state),
                  sampleCount: typeof data.sampleCount === 'number' ? data.sampleCount : prev.sampleCount,
                  progress: [...prev.progress, line].slice(-80),
                }
              : prev,
          );
          break;
        }
        case 'chat_started':
          setBusy(true);
          setBannerError('');
          updateTurn(turnId, (e) => ({ ...e, streaming: true, turnId }));
          break;
        case 'chat_token': {
          const chunk = String(data.text ?? '');
          if (!chunk) break;
          updateTurn(turnId, (e) => ({ ...e, text: `${e.text}${chunk}`, streaming: true }));
          break;
        }
        case 'chat_reasoning': {
          const thought = String(data.text ?? '');
          if (!thought) break;
          updateTurn(turnId, (e) => ({
            ...e,
            reasoning: `${e.reasoning ?? ''}${thought}`,
            streaming: true,
          }));
          break;
        }
        case 'routing_notice': {
          const route = String(data.route ?? '');
          const focused = Number(data.focusedTools ?? 0);
          const total = Number(data.totalTools ?? 0);
          updateTurn(turnId, (e) => ({
            ...e,
            routingNotice: `Routed to ${route} (${focused}/${total} tools focused)`,
          }));
          break;
        }
        case 'triage_notice': {
          const summary = String(data.summary ?? '');
          if (!summary) break;
          updateTurn(turnId, (e) => ({ ...e, triageNotice: summary }));
          break;
        }
        case 'tool_started': {
          const id = String(data.id ?? uid());
          const name = String(data.name ?? 'tool');
          const args = (data.arguments as Record<string, unknown>) ?? undefined;
          const targetId = typeof args?.element_id === 'string' ? args.element_id : '';
          const fallbackId = peekRoots(planRef.current)[0]?.id;
          const activityTarget = planNamesRef.current.has(targetId) ? targetId : fallbackId;
          if (activityTarget) startActivity(activityTarget);
          updateTurn(turnId, (e) => ({
            ...e,
            tools: [...(e.tools ?? []), { id, name, arguments: args, status: 'running' }],
          }));
          break;
        }
        case 'tool_progress': {
          const progress = String(data.text ?? '');
          if (!progress) break;
          updateTurn(turnId, (e) => {
            const tools = (e.tools ?? []).slice();
            if (tools.length > 0) {
              const last = tools.length - 1;
              tools[last] = { ...tools[last], progress };
            }
            return { ...e, tools };
          });
          break;
        }
        case 'tool_completed': {
          const id = String(data.id ?? '');
          const isError = Boolean(data.isError);
          const content = String(data.content ?? '');
          updateTurn(turnId, (e) => ({
            ...e,
            tools: (e.tools ?? []).map((t) =>
              t.id === id ? { ...t, status: isError ? 'error' : 'ok', content } : t,
            ),
          }));
          break;
        }
        case 'review_requested': {
          const req = data as unknown as ReviewRequest;
          updateTurn(turnId, (e) => ({
            ...e,
            review: { request: req, status: 'pending' },
          }));
          break;
        }
        case 'review_completed': {
          const proposalId = String(data.proposalId ?? '');
          const status = String(data.status ?? '');
          const appliedCount = Number(data.appliedCount ?? 0);
          const canUndo = Boolean(data.canUndo);
          setEntries((prev) =>
            prev.map((e) => {
              if (e.review?.request.proposalId !== proposalId) return e;
              return {
                ...e,
                review: {
                  ...e.review,
                  status: status === 'APPLIED' ? 'applied' : 'rejected',
                  appliedCount,
                  canUndo,
                },
              };
            }),
          );
          break;
        }
        case 'question_requested': {
          const req = data as unknown as QuestionRequest;
          updateTurn(turnId, (e) => ({
            ...e,
            question: { request: req, status: 'pending' },
          }));
          break;
        }
        case 'confirm_requested': {
          const req = data as unknown as ConfirmRequest;
          updateTurn(turnId, (e) => ({
            ...e,
            confirm: { request: req, status: 'pending' },
          }));
          break;
        }
        case 'smoke_run': {
          const run = data as unknown as SmokeRunSnapshot;
          if (turnId) {
            updateTurn(turnId, (e) => ({ ...e, smokeRun: run }));
          } else {
            setEntries((prev) => [
              ...prev,
              { id: uid(), role: 'assistant', text: '', createdAt: Date.now(), smokeRun: run, streaming: false },
            ]);
          }
          break;
        }
        case 'chat_completed': {
          // Replace streamed buffer cleanly with data.text after parsing trailing suggestions.
          const parsed = splitNextSuggestions(String(data.text ?? ''));
          const suggestions = Array.isArray(data.suggestions) ? data.suggestions.map(String) : [];
          for (const suggestion of parsed.suggestions) {
            if (!suggestions.includes(suggestion)) {
              suggestions.push(suggestion);
            }
          }
          const error = typeof data.error === 'string' ? data.error : undefined;
          if (data.usage) {
            setUsage(data.usage as UsageSnapshot);
          }
          setBusy(false);
          finishActivity();
          flushQueuedMessage();
          updateTurn(turnId, (e) => ({
            ...e,
            text: parsed.text,
            suggestions,
            error,
            streaming: false,
          }));
          break;
        }
      }
    },
    [flushQueuedMessage, updateTurn],
  );

  useEffect(() => {
    const onResize = () => {
      setComposerHeight((current) =>
        current === null ? null : clampComposerHeight(current, window.innerHeight),
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const unsubscribe = activeBridge.subscribe((msg: HostMessage) => {
      if (!msg || !msg.type) return;
      switch (msg.type) {
        case 'jmxProblems':
          setJmxProblems((msg.problems as { message: string; line: number; start: number }[]) ?? []);
          break;
        case 'sendFix':
          // Follow-ups belong in Chat mode too: an agent would edit the last version that loaded.
          setMode('chat');
          sendFixRef.current(String(msg.text), String(msg.prompt));
          break;
        case 'viewHidden':
          if (!peekPinnedRef.current) setPeekOpen(false);
          break;
        case 'uiState': {
          if (typeof msg.fileName === 'string') setFileName(msg.fileName);
          const savedHeight = msg.composerHeight;
          if (
            !hasSavedComposerHeightRef.current &&
            (typeof savedHeight === 'number' || savedHeight === null)
          ) {
            setComposerHeight(
              typeof savedHeight === 'number'
                ? clampComposerHeight(savedHeight, window.innerHeight)
                : null,
            );
            hasSavedComposerHeightRef.current = true;
          }
          const peek = msg.peek as (PeekLayout & { open: boolean; pinned: boolean | null }) | null;
          if (peek) {
            setPeekLayout({ width: peek.width, detailsHeight: peek.detailsHeight });
            setPeekPinChoice(peek.pinned);
            // Like the desktop plugin, only a pinned Peek reopens with the view.
            setPeekOpen(peek.open && (peek.pinned ?? peekPinnedRef.current));
          }
          break;
        }
        case 'init': {
          // Hosts that do not report daemon state are connected once they send this.
          setDaemon((prev) => {
            if (!prev) setConnection({ step: 'connected' });
            return prev ?? { phase: 'ready' };
          });
          const initModels = msg.models as ModelsResponse;
          setStatusMessage('');
          setBannerError('');
          setVersion(String(msg.version ?? ''));
          setPlan(msg.plan as PlanSnapshot);
          setModelsResponse(initModels);
          setSelectedModelId(initModels.defaultModel || 'free:feather-wand');
          setThinkingEnabled(initModels.thinkingEnabled);
          setThinkingEffort(initModels.thinkingEffort || 'medium');
          setSessions(msg.sessions as SessionsResponse);
          setProvidersResponse(msg.providers as ProvidersResponse);
          setQuickReplies((msg.quickReplies as QuickReplyItem[]) ?? []);
          if (typeof msg.quickRepliesSendImmediately === 'boolean') {
            setQuickRepliesSendImmediately(msg.quickRepliesSendImmediately);
          }
          if (msg.quickRepliesData) {
            setQuickRepliesData(msg.quickRepliesData as QuickRepliesResponse);
          }
          if (msg.settings) {
            setSettingsData(msg.settings as FeatherWandSettings);
          }
          setPrompts((msg.prompts as PromptItem[]) ?? []);
          setRuntime(msg.runtime as RuntimeStatus);
          if (msg.defaultReviewMode) {
            setReviewMode(msg.defaultReviewMode as ReviewMode);
          }
          // Default to Agent mode if a tool-capable non-free model is configured
          const chosen = initModels.models.find((m) => m.id === initModels.defaultModel);
          if (chosen?.supportsAgent) {
            setMode('agent');
          }
          break;
        }
        case 'runtimeStatus': {
          const nextRuntime = msg.runtime as RuntimeStatus;
          setRuntime(nextRuntime);
          break;
        }
        case 'daemonState': {
          const next = msg.state as DaemonState;
          setDaemon(next);
          if (next.runtime) setRuntime(next.runtime);
          if (typeof next.elapsedMs === 'number') setElapsed(next.elapsedMs);
          if (next.phase !== 'idle' && next.phase !== 'ready') setSawStart(true);
          if (next.phase === 'stopped') setBannerError('');
          if (next.phase !== 'ready') {
            // Whatever was running ended with the previous daemon.
            setBusy(false);
            setSmokeRunning(false);
            setEntries((prev) =>
              prev.map((entry) =>
                entry.streaming
                  ? { ...entry, streaming: false, error: 'JMeter stopped before this reply finished.' }
                  : entry,
              ),
            );
          }
          break;
        }
        case 'connection': {
          const step = msg.step as Connection['step'];
          setConnection((prev) => ({
            step,
            error: typeof msg.error === 'string' ? msg.error : undefined,
            failedAt: step === 'failed' ? (prev.step === 'data' ? 'data' : 'plan') : undefined,
          }));
          if (step === 'connected') setSawStart(false);
          break;
        }
        case 'openProviderSetup':
          openSettings('providers');
          break;
        case 'status':
          setStatusMessage(String(msg.message ?? ''));
          break;
        case 'sse':
          handleSse(String(msg.eventType ?? ''), (msg.data as Record<string, unknown>) ?? {});
          break;
        case 'planUpdated':
          setPlan(msg.plan as PlanSnapshot);
          break;
        case 'elementDetails':
          setElementDetails(msg.details as ElementDetails);
          break;
        case 'planSearchResult':
          setSearchResult(msg.result as PlanSearchResult);
          break;
        case 'modelsUpdated': {
          const updated = msg.models as ModelsResponse;
          setModelsResponse(updated);
          setThinkingEnabled(updated.thinkingEnabled);
          setThinkingEffort(updated.thinkingEffort);
          break;
        }
        case 'sessionsUpdated':
          setSessions(msg.sessions as SessionsResponse);
          break;
        case 'sessionReset':
          restoreQueuedMessage();
          planNameHistoryRef.current.clear();
          setSessions(msg.sessions as SessionsResponse);
          setEntries([]);
          setAttachments([]);
          setUsage(null);
          setBusy(false);
          if (settingsDataRef.current?.defaultReviewMode) {
            setReviewMode(settingsDataRef.current.defaultReviewMode);
          }
          break;
        case 'sessionLoaded': {
          restoreQueuedMessage();
          const loaded = msg.session as LoadedSession;
          setEntries(
            (loaded.turns ?? []).map((t) => {
              const parsed = t.role === 'assistant' ? splitNextSuggestions(t.text) : null;
              return {
                id: uid(),
                role: t.role,
                createdAt: t.timestamp || undefined,
                text: parsed?.text ?? t.text,
                ...(parsed && parsed.suggestions.length > 0 ? { suggestions: parsed.suggestions } : {}),
                streaming: false,
              };
            }),
          );
          if (loaded.model) {
            setSelectedModelId(loaded.model);
          }
          setSessions((prev) => (prev ? { ...prev, activeSessionId: loaded.id } : prev));
          break;
        }
        case 'attachmentAdded': {
          const added = msg.attachment as PendingAttachment;
          setAttachments((prev) => [...prev, added]);
          break;
        }
        case 'smokeRunning':
          setSmokeRunning(Boolean(msg.running));
          break;
        case 'smokeDone': {
          const result = msg.result as {
            totalSamples: number;
            passed: number;
            failed: number;
            elapsedMs: number;
            smokeRun?: SmokeRunSnapshot;
          };
          if (!result.smokeRun) {
            setEntries((prev) => [
              ...prev,
              {
                id: uid(),
                role: 'assistant',
                text: `Smoke test completed: **${result.passed}/${result.totalSamples}** passed in ${result.elapsedMs} ms.`,
                createdAt: Date.now(),
                streaming: false,
              },
            ]);
          }
          break;
        }
        case 'preflightResult':
          setPreflightRunning(false);
          setPreflightFindings((msg.findings as PreflightFinding[]) ?? []);
          break;
        case 'spendUpdated':
          setSpendStatus(msg.spend as SpendStatus);
          break;
        case 'workloadResult':
          setWorkloadCalculating(false);
          setWorkloadResult(msg.result as WorkloadResult);
          break;
        case 'correlationCandidates':
          setCorrelationScanning(false);
          setCorrelationCandidates((msg.candidates as CorrelationCandidateItem[]) ?? []);
          break;
        case 'correlationApplied':
          setCorrelationApplied(Number(msg.applied ?? 0));
          setCorrelationCandidates([]);
          break;
        case 'recordStatus':
          setRecordStatus(msg.status as RecordStatus);
          if (typeof msg.ownedByCurrentPlan === 'boolean') {
            setRecordOwnedByPlan(msg.ownedByCurrentPlan);
          }
          break;
        case 'connectorsUpdated':
          setConnectorsData(msg.connectors as ConnectorsResponse);
          setConnectorTesting(false);
          setConnectorSaveError(null);
          break;
        case 'connectorTestResult':
          setConnectorTesting(false);
          setConnectorTestResult(msg.result as ConnectorTestResult);
          break;
        case 'connectorSaveError':
          setConnectorSaveError(String(msg.error ?? 'Could not save connector'));
          break;
        case 'settingsUpdated': {
          const next = msg.settings as FeatherWandSettings;
          setSettingsData(next);
          break;
        }
        case 'quickRepliesUpdated': {
          const qr = msg.quickReplies as QuickRepliesResponse;
          setQuickRepliesData(qr);
          setQuickReplies(qr.replies ?? []);
          setQuickRepliesSendImmediately(Boolean(qr.sendImmediately));
          setQuickRepliesLoading(false);
          break;
        }
        case 'promptsUpdated':
          setPrompts((msg.prompts as PromptItem[]) ?? []);
          setPromptSaveError(null);
          setPromptSaveVersion((v) => v + 1);
          break;
        case 'promptSaveError':
          setPromptSaveError(String(msg.error ?? 'Could not save prompt'));
          break;
        case 'providerTestResult':
          setProviderTesting(false);
          setProviderTestResult({
            providerId: providerTestProviderIdRef.current ?? '',
            result: msg.result as ProviderTestResult,
          });
          break;
        case 'providerSaved': {
          setProviderTesting(false);
          const updatedModels = msg.models as ModelsResponse;
          setModelsResponse(updatedModels);
          setProvidersResponse(msg.providers as ProvidersResponse);
          setSelectedModelId(updatedModels.defaultModel || selectedModelIdRef.current);
          setProviderTestResult({
            providerId: providerTestProviderIdRef.current ?? '',
            result: {
              ok: true,
              outcome: 'SAVED',
              modelCount: updatedModels.models.length,
              reason: '',
            },
          });
          break;
        }
        case 'daemonError':
        case 'toastError':
          setStatusMessage('');
          setBusy(false);
          restoreQueuedMessage();
          setWorkloadCalculating(false);
          setCorrelationScanning(false);
          setPreflightRunning(false);
          setConnectorTesting(false);
          setProviderTesting(false);
          setQuickRepliesLoading(false);
          setBannerError(String(msg.error ?? 'Unexpected error'));
          break;
      }
    });

    post({ type: 'ready' });
    return unsubscribe;
  }, [activeBridge, flushQueuedMessage, handleSse, openSettings, post, restoreQueuedMessage, setElapsed]);

  const expandMessage = useCallback((text: string, mentions: ElementMention[]) => {
    let expanded = text;
    if (text.includes('@this') && elementDetailsRef.current) {
      const el = elementDetailsRef.current;
      expanded = `${text}\n\n[Selected element: ${el.name} (${el.type}), id=${el.id}]`;
    }
    if (text.includes('@testplan') && planRef.current) {
      expanded = `${expanded}\n\n[Active test plan: ${planRef.current.planName} (${planRef.current.planPath ?? 'unsaved'})]`;
    }
    for (const { token, id, type } of mentionedElements(text, mentions)) {
      expanded = `${expanded}\n\n[Mentioned element: ${token.slice(2, -1)} (${type}), id=${id}]`;
    }
    return expanded;
  }, []);

  useEffect(() => {
    if (status === 'ready') post({ type: 'chatReady' });
    else if (status === 'blocked') restoreQueuedMessage();
  }, [status, post, restoreQueuedMessage]);

  const sendPrepared = useCallback(
    (text: string, expanded: string, options: PreparedMessageOptions) => {
      if (!text.trim()) return;
      const attachmentIds = options.isFix ? [] : attachments.map((a) => a.id);
      const createdAt = Date.now();
      const source = replySource(options.model, modelsRef.current, options.mode);
      setEntries((prev) => [
        ...prev,
        { id: uid(), role: 'user', text, createdAt, mentions: options.mentions, ...(options.isFix ? { fixPrompt: expanded } : {}) },
        { id: uid(), role: 'assistant', text: '', createdAt, source, streaming: true },
      ]);
      if (!options.isFix) setAttachments([]);
      setBusy(true);
      setBannerError('');
      if (!peekPinnedRef.current) setPeekOpen(false);
      post({
        type: 'sendMessage',
        message: expanded,
        model: options.model,
        mode: options.mode,
        reviewMode: options.reviewMode,
        isFix: options.isFix,
        attachmentIds,
      });
    },
    [attachments, post],
  );
  sendPreparedRef.current = sendPrepared;

  const sendFix = (text: string, prompt: string) =>
    sendPrepared(text, prompt, {
      mode: 'chat',
      reviewMode: reviewModeRef.current,
      model: selectedModelIdRef.current,
      isFix: true,
    });
  sendFixRef.current = sendFix;

  const sendMessage = useCallback(
    (rawMessage: string) => {
      const text = rawMessage.trim();
      if (!text) return;
      const mentions = mentionedElements(text, mentionsRef.current);
      sendPrepared(text, expandMessage(text, mentions), {
        mentions,
        mode: modeRef.current,
        reviewMode: reviewModeRef.current,
        model: selectedModelIdRef.current,
      });
    },
    [expandMessage, sendPrepared],
  );

  const handleComposerSend = (message: string) => {
    if (status === 'blocked') {
      setExternalDraft({ id: Date.now(), text: message });
      return;
    }
    if (status === 'ready' && !busy) {
      sendMessage(message);
      return;
    }
    const text = message.trim();
    if (!text) return;
    const mentions = mentionedElements(text, mentionsRef.current);
    const next = appendQueuedMessage(queuedMessageRef.current, {
      text,
      expanded: expandMessage(text, mentions),
      mentions,
      mode: modeRef.current,
      reviewMode: reviewModeRef.current,
      model: selectedModelIdRef.current,
    });
    queuedMessageRef.current = next;
    setQueuedMessage(next);
  };

  useEffect(() => {
    const message = queuedMessageRef.current;
    if (status !== 'ready' || busy || !message) return;
    queuedMessageRef.current = null;
    setQueuedMessage(null);
    // Queued before the models and plan were known. The mode is the one shown when it was written.
    sendPrepared(message.text, expandMessage(message.text, message.mentions), { ...message, model: selectedModelIdRef.current });
  }, [status, busy, expandMessage, sendPrepared]);

  const handleRetry = (assistantIndex: number) => {
    for (let i = assistantIndex - 1; i >= 0; i--) {
      if (entries[i].role === 'user') {
        const { text, fixPrompt } = entries[i];
        if (fixPrompt && status === 'ready') sendFix(text, fixPrompt);
        else if (!fixPrompt) handleComposerSend(text);
        return;
      }
    }
  };

  const selectedIsLive =
    selectedElementId !== null && !selectedElementId.startsWith('staged:') && planNames.has(selectedElementId);
  const planVersion = plan?.version;
  useEffect(() => {
    if (selectedIsLive) post({ type: 'selectElement', id: selectedElementId });
  }, [selectedElementId, selectedIsLive, planVersion, post]);

  const handleSearchPlan = useCallback((query: string) => post({ type: 'searchPlan', query }), [post]);

  const handleMentionElement = (node: PlanNode) => {
    const token = mentionToken(node.name || node.typeLabel || node.type);
    mentionsRef.current.push({ token, id: node.id, type: node.typeLabel ?? node.type });
    if (isNarrow && !peekPinned) setPeekOpen(false);
    setExternalDraft({ id: Date.now(), text: `${token} `, inline: true });
  };

  const peekStateRef = useRef<string>();
  useEffect(() => {
    const state = { open: peekOpen, pinned: peekPinChoice, ...peekLayout };
    const key = JSON.stringify(state);
    if (peekStateRef.current !== undefined && peekStateRef.current !== key) {
      post({ type: 'setPeekState', state });
    }
    peekStateRef.current = key;
  }, [peekOpen, peekPinChoice, peekLayout, post]);

  const handleDecideReview = (
    proposalId: string,
    selectedIds: string[],
    acceptForRun: boolean,
    reject: boolean,
  ) => {
    post({ type: 'decideReview', proposalId, selectedIds, acceptForRun, reject });
  };

  const handleUndoReview = (proposalId: string) => {
    post({ type: 'undoReview', proposalId });
    setEntries((prev) =>
      prev.map((e) =>
        e.review?.request.proposalId === proposalId
          ? { ...e, review: { ...e.review, status: 'undone', canUndo: false } }
          : e,
      ),
    );
  };

  const handleAnswerQuestion = (
    questionId: string,
    answers: Array<{ selected: string[]; text: string; skipped: boolean }>,
    cancelled: boolean,
  ) => {
    post({ type: 'answerQuestion', questionId, answers, cancelled });
    setEntries((prev) =>
      prev.map((e) =>
        e.question?.request.questionId === questionId
          ? { ...e, question: { ...e.question, status: cancelled ? 'cancelled' : 'answered' } }
          : e,
      ),
    );
  };

  const handleDecideConfirm = (confirmId: string, allow: boolean) => {
    post({ type: 'decideConfirm', confirmId, allow });
    setEntries((prev) =>
      prev.map((e) =>
        e.confirm?.request.confirmId === confirmId
          ? { ...e, confirm: { ...e.confirm, status: allow ? 'allowed' : 'denied' } }
          : e,
      ),
    );
  };

  const runtimeReady = status === 'ready';
  runtimeReadyRef.current = runtimeReady;

  useEffect(() => {
    const becameReady = runtimeReady && !wasRuntimeReadyRef.current;
    wasRuntimeReadyRef.current = runtimeReady;
    if (!becameReady || settingsSection === null) return;
    const sectionNeedsRuntime = SETTINGS_SECTIONS.find((entry) => entry.id === settingsSection)!.needsRuntime;
    if (sectionNeedsRuntime) loadSettingsSection(settingsSection);
  }, [runtimeReady, settingsSection, loadSettingsSection]);

  const handleStartupAction = (action: StartupAction) => {
    const messages: Record<Exclude<StartupAction, 'copy'>, string> = {
      retry: 'recheckRuntime',
      restart: 'restartDaemon',
      install: 'runtimeBootstrap',
      cancel: 'cancelSetup',
      chooseJava: 'runtimeSelectJava',
      chooseJMeter: 'runtimeSelectJMeterHome',
      log: 'showLog',
    };
    if (action === 'copy') {
      post({ type: 'copyText', text: daemon?.failure?.detail ?? connection.error ?? '' });
    } else {
      post({ type: messages[action] });
    }
  };

  const isStopped = daemon?.phase === 'stopped';
  const showStartup =
    daemon !== null && !isStopped && status !== 'ready' && (sawStart || connection.step === 'failed');
  const startup = showStartup ? startupView(daemon, connection, fileName, elapsedMs) : null;
  const isSettingUp = daemon?.phase === 'setup';
  const isWaitingForUser = status === 'blocked' || isSettingUp;

  const settingsContent = (() => {
    switch (settingsSection) {
      case 'general':
        return (
          <GeneralSettings
            settings={settingsData}
            onUpdate={(patch) => post({ type: 'saveSettings', patch })}
          />
        );
      case 'providers':
        return (
          <ProvidersSettings
            providersResponse={providersResponse}
            testResult={providerTestResult}
            testing={providerTesting}
            onTest={(payload) => {
              providerTestProviderIdRef.current = payload.id;
              setProviderTestResult(null);
              setProviderTesting(true);
              post({ type: 'testProvider', ...payload });
            }}
            onSave={(payload) => {
              providerTestProviderIdRef.current = payload.id;
              post({ type: 'saveProvider', ...payload });
            }}
          />
        );
      case 'connectors':
        return (
          <ConnectorsSettings
            data={connectorsData}
            testResult={connectorTestResult}
            testing={connectorTesting}
            saveError={connectorSaveError}
            onTest={(payload) => {
              setConnectorTesting(true);
              setConnectorTestResult(null);
              post({ type: 'testConnector', ...payload });
            }}
            onSave={(payload) => {
              setConnectorSaveError(null);
              post({ type: 'saveConnector', ...payload });
            }}
            onRemove={(id, name) => post({ type: 'removeConnector', id, name })}
          />
        );
      case 'prompts':
        return (
          <PromptsSettings
            prompts={prompts}
            initialDraft={promptInitialDraft}
            saveError={promptSaveError}
            saveVersion={promptSaveVersion}
            onSave={(payload) => {
              setPromptSaveError(null);
              post({ type: 'savePrompt', ...payload });
            }}
            onDelete={(name) => post({ type: 'deletePrompt', name })}
            onUsePrompt={(body) => {
              setExternalDraft({ id: Date.now(), text: body });
              closeSettings();
            }}
          />
        );
      case 'quickReplies':
        return (
          <QuickRepliesSettings
            data={quickRepliesData}
            loading={quickRepliesLoading}
            onSave={(payload) => post({ type: 'saveQuickReplies', ...payload })}
          />
        );
      case 'spending':
        return (
          <SpendingSettings
            spend={spendStatus}
            onSave={(limits) => post({ type: 'saveSpendLimits', ...limits })}
          />
        );
      case 'jmeter':
        return (
          <JMeterSettings
            runtime={runtime}
            bootstrapping={isSettingUp}
            progressMessage={isSettingUp && daemon.setup ? `${SETUP_LABELS[daemon.setup.step]}…` : ''}
            progressPercent={isSettingUp ? setupPercent(daemon.setup) : null}
            onBootstrap={() => post({ type: 'runtimeBootstrap' })}
            onCancel={() => post({ type: 'cancelSetup' })}
            onSelectJMeterHome={() => post({ type: 'runtimeSelectJMeterHome' })}
            onSelectJar={() => post({ type: 'runtimeSelectJar' })}
          />
        );
      default:
        return null;
    }
  })();

  return (
    <div className={`fw-shell ${settingsData?.reduceMotion ? 'fw-reduce-motion' : ''}`}>
      <div className="fw-chat-view" hidden={settingsSection !== null}>
        <HeaderBar
          version={version}
          sidebarOpen={sidebarOpen}
          peekOpen={peekOpen}
          smokeRunning={smokeRunning}
          recordingActive={Boolean(recordStatus?.active)}
          recordingSamples={recordStatus?.sampleCount ?? 0}
          runtimeReady={status === 'ready'}
          daemon={daemon}
          runtime={runtime}
          onStartupAction={handleStartupAction}
          onOpenJMeterSettings={() => openSettings('jmeter')}
          canExportChat={entries.length > 0}
          preflightRunning={preflightRunning}
          onToggleSidebar={() => {
            const panes = togglePane({ sidebarOpen, peekOpen }, 'sidebar', isNarrow);
            setSidebarOpen(panes.sidebarOpen);
            setPeekOpen(panes.peekOpen);
          }}
          onTogglePeek={() => {
            const panes = togglePane({ sidebarOpen, peekOpen }, 'peek', isNarrow);
            setSidebarOpen(panes.sidebarOpen);
            setPeekOpen(panes.peekOpen);
          }}
          onNewChat={() => post({ type: 'newSession' })}
          onOpenXml={() => post({ type: 'openRawXml' })}
          onRunSmoke={() => post({ type: 'runSmoke', threads: 1, loops: 1, timeoutSeconds: 60 })}
          onOpenRecord={() => {
            setRecordModalOpen(true);
            post({ type: 'getRecordStatus' });
          }}
          onOpenSettings={() => openSettings('general')}
          onOpenWorkload={() => {
            setWorkloadModalOpen(true);
          }}
          onOpenCorrelation={() => {
            setCorrelationApplied(null);
            setCorrelationModalOpen(true);
            setCorrelationScanning(true);
            post({ type: 'scanCorrelation' });
          }}
          onExportCurrentChat={(format) => {
            post({ type: 'exportSession', id: sessions?.activeSessionId ?? '', format });
          }}
          onRunPreflight={() => {
            setPreflightRunning(true);
            post({ type: 'runPreflight' });
          }}
          onCopyMcpConfig={() => post({ type: 'copyMcpConfig' })}
        />

        <div className="fw-body">
          {sidebarOpen && (
            <SessionSidebar
              sessions={sessions}
              emptyText={isWaitingForUser ? 'Chats appear when JMeter is ready.' : 'Loading chats…'}
              onLoadSession={(id) => {
                if (isNarrow) setSidebarOpen(false);
                post({ type: 'loadSession', id });
              }}
              onSessionAction={(id, action, value) => post({ type: 'sessionAction', id, action, value })}
              onExportSession={(id, format) => post({ type: 'exportSession', id, format })}
            />
          )}

          <main
            className="fw-center"
            onMouseDown={() => {
              if (isNarrow) {
                setSidebarOpen(false);
                if (!peekPinned) setPeekOpen(false);
              }
            }}
          >
            {statusMessage && (
              <div className="fw-banner fw-banner-info">
                <span>{statusMessage}</span>
              </div>
            )}

            {isStopped && (
              <StartupBanner
                title="JMeter stopped unexpectedly."
                description="Your open test plan is unchanged."
                action="Restart JMeter"
                onRetry={() => handleStartupAction('restart')}
                onLog={() => handleStartupAction('log')}
              />
            )}
            {startup && entries.length > 0 && status === 'blocked' && (
              <StartupBanner
                title={`${startup.title}.`}
                description={startup.description}
                action={startup.actions[0].label}
                onRetry={() => handleStartupAction(startup.actions[0].id)}
                onLog={() => handleStartupAction('log')}
              />
            )}

            {bannerError && (
              <div className="fw-banner fw-banner-error" role="alert">
                <span>{bannerError}</span>
                <button
                  type="button"
                  className="fw-icon-btn"
                  aria-label="Dismiss error"
                  onClick={() => setBannerError('')}
                >
                  <CloseIcon size={12} />
                </button>
              </div>
            )}

            {jmxProblems.length > 0 && (
              <div className="fw-banner fw-banner-error fw-banner-row" role="status">
                <span>
                  Line {jmxProblems[0].line}: {jmxProblems[0].message}
                  {jmxProblems.length > 1 && ` (${jmxProblems.length - 1} more)`}
                </span>
                <button
                  type="button"
                  className="fw-btn fw-btn-sm"
                  disabled={busy}
                  onClick={() => {
                    post({ type: 'fixProblem', start: jmxProblems[0].start });
                  }}
                >
                  Fix with AI
                </button>
              </div>
            )}

            {preflightRunning ? (
              <div className="fw-banner">Checking the test plan…</div>
            ) : (
              preflightFindings &&
              (preflightFindings.length === 0 ? (
                <div className="fw-banner fw-banner-row">
                  <span>Preflight check found no problems.</span>
                  <button
                    type="button"
                    className="fw-icon-btn"
                    aria-label="Dismiss preflight"
                    onClick={() => setPreflightFindings(null)}
                  >
                    <CloseIcon size={12} />
                  </button>
                </div>
              ) : (
                <div
                className="fw-banner fw-banner-warn fw-banner-stack fw-preflight-banner"
                role="region"
                aria-label="Preflight findings"
                tabIndex={0}
              >
                  <div className="fw-banner-row">
                    <strong>{preflightSummaryLabel(preflightFindings.length)}</strong>
                    <button
                      type="button"
                      className="fw-icon-btn"
                      aria-label="Dismiss preflight"
                      onClick={() => setPreflightFindings(null)}
                    >
                      <CloseIcon size={12} />
                    </button>
                  </div>
                  {preflightFindings.slice(0, 6).map((finding, index) => {
                    const severityLabel = preflightSeverityLabel(finding.severity);
                    return (
                      <div key={`${finding.title}-${index}`} className="fw-preflight-item">
                        <div className="fw-preflight-item-line">
                          <strong>{finding.title}</strong> {finding.detail}
                          {severityLabel && (
                            <span className="fw-small fw-muted fw-preflight-severity">
                              {severityLabel}
                            </span>
                          )}
                        </div>
                        {finding.elementPath && (
                          <div className="fw-small fw-muted fw-preflight-path">
                            {finding.elementPath}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {preflightFindings.length > 6 && (
                    <div className="fw-small fw-muted">
                      and {preflightFindings.length - 6} more
                    </div>
                  )}
                </div>
              ))
            )}

            <div className="fw-transcript">
              {entries.length === 0 ? (
                <WelcomeView
                  startup={startup}
                  elapsedMs={elapsedMs}
                  onStarter={handleComposerSend}
                  onStartupAction={handleStartupAction}
                />
              ) : (
                <TranscriptView
                  entries={entries}
                  quickReplies={quickReplies}
                  hideFirstSuggestion={composerEmpty}
                  resolveName={resolveElementName}
                  onCopy={(text) => post({ type: 'copyText', text })}
                  onRetry={handleRetry}
                  onQuickReply={(message) => {
                    if (quickRepliesSendImmediately) {
                      handleComposerSend(message);
                    } else {
                      setExternalDraft({ id: Date.now(), text: message });
                    }
                  }}
                  onDecideReview={handleDecideReview}
                  onUndoReview={handleUndoReview}
                  onAnswerQuestion={handleAnswerQuestion}
                  onDecideConfirm={handleDecideConfirm}
                  onEdit={({ text, mentions = [] }) => {
                    mentionsRef.current.push(...mentions);
                    setExternalDraft({ id: Date.now(), text, focus: true });
                  }}
                  onSaveAsPrompt={(text) => {
                    const firstLine = text.split('\n')[0].trim().slice(0, 40) || 'Saved prompt';
                    openSettings('prompts', { promptDraft: { name: firstLine, body: text } });
                  }}
                />
              )}
            </div>

            <Composer
              busy={busy}
              runtimeReady={status === 'ready'}
              canQueue={status === 'starting'}
              mode={mode}
              reviewMode={reviewMode}
              selectedModel={selectedModel}
              thinkingEnabled={thinkingEnabled}
              thinkingEffort={thinkingEffort}
              usage={usage}
              attachments={attachments}
              prompts={prompts}
              suggestion={lastSuggestion}
              onDraftEmptyChange={setComposerEmpty}
              externalDraft={externalDraft}
              height={composerHeight}
              onHeightChange={(height) => {
                const next =
                  height === null ? null : clampComposerHeight(height, window.innerHeight);
                hasSavedComposerHeightRef.current = true;
                setComposerHeight(next);
                activeBridge.setState?.({ composerHeight: next });
                post({ type: 'setComposerHeight', height: next });
              }}
              queuedMessage={queuedMessage}
              restoreDraft={restoreDraft}
              onEditQueued={() => restoreQueuedMessage(true)}
              onRemoveQueued={() => {
                queuedMessageRef.current = null;
                setQueuedMessage(null);
              }}
              onModeChange={setMode}
              onReviewModeChange={setReviewMode}
              onOpenModelPicker={() => setModelPickerOpen(true)}
              onUpdateReasoning={(enabled, effort) => {
                setThinkingEnabled(enabled);
                setThinkingEffort(effort);
                post({ type: 'updateReasoning', enabled, effort });
              }}
              onPickAttachment={() => post({ type: 'pickAttachment' })}
              onPasteImage={(fileName, mimeType, base64) =>
                post({ type: 'pasteImage', fileName, mimeType, base64 })
              }
              onRemoveAttachment={(id) => {
                setAttachments((prev) => prev.filter((a) => a.id !== id));
                post({ type: 'removeAttachment', id });
              }}
              onSend={handleComposerSend}
              onStop={() => {
                restoreQueuedMessage();
                post({ type: 'stopChat' });
              }}
            />
          </main>

          {peekOpen && (
            <PlanPeekPanel
              emptyText={isWaitingForUser ? 'Opens when JMeter is ready.' : `Opening ${fileName}…`}
              plan={plan}
              selectedId={selectedElementId}
              elementDetails={elementDetails}
              searchResult={searchResult}
              activityId={activityId}
              pinned={peekPinned}
              layout={peekLayout}
              onSelectElement={setSelectedElementId}
              onSearch={handleSearchPlan}
              onEditElement={(node, path) =>
                post(
                  node.isScript
                    ? { type: 'editGroovyScript', id: node.id, language: node.scriptLanguage }
                    : { type: 'editElement', name: node.name, path },
                )
              }
              onToggleElement={(node) =>
                post({ type: 'toggleElement', id: node.id, name: node.name, enabled: !node.enabled })
              }
              onMention={handleMentionElement}
              onCopy={(text) => post({ type: 'copyText', text })}
              onSavePlan={() => post({ type: 'savePlan' })}
              onPinnedChange={setPeekPinChoice}
              onLayoutChange={setPeekLayout}
              onClose={() => setPeekOpen(false)}
            />
          )}
        </div>
      </div>
      {settingsSection !== null && (
        <SettingsView
          section={settingsSection}
          isNarrow={isNarrow}
          runtimeReady={runtimeReady}
          statusMessage={statusMessage}
          bannerError={bannerError}
          onSectionChange={openSettings}
          onRecheckRuntime={() => handleStartupAction(isStopped || daemon?.phase === 'failed' ? 'restart' : 'retry')}
          onBack={closeSettings}
          onDismissError={() => setBannerError('')}
        >
          {settingsContent}
        </SettingsView>
      )}

      {modelPickerOpen && (
        <ModelPickerModal
          modelsResponse={modelsResponse}
          selectedModelId={selectedModelId}
          onSelect={(id) => setSelectedModelId(id)}
          onTogglePin={(id) => post({ type: 'togglePin', id })}
          onRefresh={() => post({ type: 'refreshModels' })}
          onOpenProviders={() => openSettings('providers')}
          onClose={() => setModelPickerOpen(false)}
        />
      )}

      {workloadModalOpen && (
        <WorkloadDesignerModal
          result={workloadResult}
          calculating={workloadCalculating}
          onCalculate={(query) => {
            setWorkloadCalculating(true);
            post({ type: 'calculateWorkload', query });
          }}
          onCopy={(text) => post({ type: 'copyText', text })}
          onClose={() => setWorkloadModalOpen(false)}
        />
      )}

      {correlationModalOpen && (
        <CorrelationModal
          candidates={correlationCandidates}
          scanning={correlationScanning}
          appliedCount={correlationApplied}
          onScan={() => {
            setCorrelationApplied(null);
            setCorrelationScanning(true);
            post({ type: 'scanCorrelation' });
          }}
          onApply={(indices) => {
            post({ type: 'applyCorrelation', indices });
          }}
          onClose={() => setCorrelationModalOpen(false)}
        />
      )}

      {recordModalOpen && (
        <RecordModal
          status={recordStatus}
          selectedModelId={selectedModelId}
          canCorrelateRecorded={recordOwnedByPlan}
          onStart={(payload) => post({ type: 'startRecording', ...payload })}
          onBeginStep={(name) => post({ type: 'beginRecordStep', name })}
          onStop={() => post({ type: 'stopRecording' })}
          onCopy={(text) => post({ type: 'copyText', text })}
          onOpenCorrelation={() => {
            setCorrelationApplied(null);
            setCorrelationModalOpen(true);
            setCorrelationScanning(true);
            post({ type: 'scanCorrelation' });
          }}
          onClose={() => setRecordModalOpen(false)}
        />
      )}

    </div>
  );
};
