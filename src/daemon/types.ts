export type ElementCategory =
  | 'plan'
  | 'thread-group'
  | 'sampler'
  | 'controller'
  | 'assertion'
  | 'timer'
  | 'pre-processor'
  | 'post-processor'
  | 'config'
  | 'listener'
  | 'other';

export type ChangeKind = 'ADDED' | 'REMOVED' | 'CHANGED' | 'MOVED';

export interface PropertyChange {
  name: string;
  before: string | null;
  after: string | null;
}

/** A pending review change shown on a plan row before it is applied. */
export interface PlanNodeChange {
  kinds: ChangeKind[];
  beforePath: string;
  afterPath: string;
  movedTo?: string;
  javaParametersPending: boolean;
  properties: PropertyChange[];
}

export interface PlanNode {
  id: string;
  name: string;
  className: string;
  type: string;
  guiClass: string;
  category: ElementCategory;
  enabled: boolean;
  summary: string;
  isScript: boolean;
  scriptLanguage?: string;
  changeKind?: ChangeKind;
  /** Friendly element type; absent on daemons before the Peek details release. */
  typeLabel?: string;
  warning?: boolean;
  change?: PlanNodeChange;
  children: PlanNode[];
}

export interface PlanSnapshot {
  planPath: string | null;
  planName: string;
  dirty: boolean;
  version: number;
  pendingChanges: number;
  /** Elements that use an undefined variable; absent on daemons without Peek details. */
  undefinedVariables?: number;
  root: PlanNode;
  xml?: string;
}

export interface ElementVariable {
  name: string;
  source: string;
  confidence: 'CONFIRMED' | 'POSSIBLE' | 'UNDEFINED';
  sourceId?: string;
}

export interface ElementProperty {
  name: string;
  value: string;
  structured: boolean;
}

export interface InspectionEntry {
  label: string;
  value: string;
  targetId?: string;
}

export interface ElementInspection {
  inheritedDefaults: string | null;
  body: string | null;
  headers: InspectionEntry[];
  parameters: InspectionEntry[];
  sections: { title: string; entries: InspectionEntry[] }[];
  codeBlocks: { label: string; language: string; code: string }[];
  extractors: { variable: string; expression: string }[];
  definedVariables: string[];
}

export interface PlanSearchResult {
  query: string;
  ids: string[];
}

export interface ElementDetails {
  id: string;
  name: string;
  type: string;
  className: string;
  category: ElementCategory;
  enabled: boolean;
  method: string;
  url: string;
  assertions: string[];
  variables: ElementVariable[];
  isScript: boolean;
  scriptLanguage?: string;
  script?: string;
  properties: ElementProperty[];
  typeLabel?: string;
  inspection?: ElementInspection;
}

export interface ModelInfo {
  id: string;
  provider: string;
  displayName: string;
  pinned: boolean;
  recent: boolean;
  supportsAgent: boolean;
  vision: boolean;
  thinking: boolean;
  toggleableThinking?: boolean;
  contextWindow: number;
  costIn: number;
  costOut: number;
  effortLevels: string[];
}

export interface ModelsResponse {
  defaultModel: string;
  thinkingEnabled: boolean;
  thinkingEffort: string;
  models: ModelInfo[];
}

export interface ProviderInfo {
  id: string;
  displayName: string;
  hint: string;
  description: string;
  requiresKey: boolean;
  keyProperty: string;
  consoleUrl: string;
  configured: boolean;
  baseUrl?: string;
  models?: string;
  port?: string;
}

export interface ProvidersResponse {
  propertiesPath: string;
  providers: ProviderInfo[];
}

export interface SessionSummary {
  id: string;
  title: string;
  pinned: boolean;
  archived: boolean;
  updatedAt: number;
  deletedAt: number;
  model: string;
  turnCount: number;
  testPlanKey: string;
  testPlanName: string;
}

export interface SessionsResponse {
  activeSessionId: string;
  sessions: SessionSummary[];
  trash: SessionSummary[];
}

export interface SessionTurn {
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  completed?: boolean;
}

export interface LoadedSession {
  id: string;
  title: string;
  model: string;
  pinned: boolean;
  archived: boolean;
  testPlanKey: string;
  testPlanName: string;
  turns: SessionTurn[];
}

export interface ReviewNodeChange {
  id: string;
  name: string;
  className: string;
  type: string;
  kinds: ChangeKind[];
  beforePath: string;
  afterPath: string;
  properties: PropertyChange[];
}

export interface ReviewGroup {
  id: string;
  requires: string[];
  nodes: ReviewNodeChange[];
}

export interface ReviewRequest {
  turnId: string;
  proposalId: string;
  groups: ReviewGroup[];
}

export interface QuestionItem {
  question: string;
  allowMultiple: boolean;
  allowFreeText: boolean;
  options: string[];
}

export interface QuestionRequest {
  turnId: string;
  questionId: string;
  questions: QuestionItem[];
}

export interface ConfirmRequest {
  turnId: string;
  confirmId: string;
  toolName: string;
  arguments: Record<string, unknown>;
}

export interface LatencyStats {
  medianMs?: number;
  maxMs?: number;
  p50Ms?: number;
  p95Ms?: number;
  p99Ms?: number;
  estimated?: boolean;
}

export interface SamplerStats {
  label: string;
  samples: number;
  jmeterErrors: number;
  softFailures: number;
  responseCode: string;
  firstAssertionMessage: string;
  latency: LatencyStats;
}

export interface TransactionStats {
  label: string;
  samples: number;
  failed: number;
  latency: LatencyStats;
  failingRequest?: {
    label: string;
    responseCode: string;
    firstAssertionMessage: string;
  };
}

export interface SmokeRunSnapshot {
  turnId?: string;
  runId: string;
  source: string;
  startedAt: string | null;
  planName: string;
  samples: number;
  usersStarted: number;
  peakActiveThreads: number;
  jmeterErrors: number;
  softFailures: number;
  errorRate: number;
  timedOut: boolean;
  stopped: boolean;
  hasTransactionFailures: boolean;
  latency: LatencyStats;
  samplers: SamplerStats[];
  topFailures: SamplerStats[];
  transactions: TransactionStats[];
}

export interface QuickReplyItem {
  icon: string;
  label: string;
  message: string;
  symbol?: string;
}

export interface PromptItem {
  name: string;
  body: string;
  preview: string;
  builtin: boolean;
}

export interface RuntimeStatus {
  ready: boolean;
  javaPath: string | null;
  javaVersion: number | null;
  javaSource: string;
  jmeterHome: string | null;
  jmeterSource: 'setting' | 'env' | 'bootstrapped' | 'detected' | 'missing';
  daemonJar: string | null;
  jarSource: 'setting' | 'jmeter-ext' | 'bootstrapped' | 'missing';
  issues: string[];
}

export interface DaemonHandshake {
  ready: boolean;
  port: number;
  token: string;
  url: string;
  mcpUrl: string;
  version: string;
  planPath?: string;
}

export interface UsageSnapshot {
  inputTokens: number;
  outputTokens: number;
  lastInputTokens: number;
  costUsd: number;
  costKnown: boolean;
  calls: number;
}

export interface SpendStatus {
  conversationUsd: number;
  todayUsd: number;
  monthUsd: number;
  limits: {
    conversation: number;
    day: number;
    month: number;
  };
  verdict: {
    level: 'OK' | 'WARN' | 'BLOCK' | string;
    scope: string;
    description: string;
  };
  propertiesPath: string;
  saved?: boolean;
  warning?: string;
}

export interface WorkloadResult {
  threads: number;
  rampSeconds: number;
  holdSeconds: number;
  agents: number;
  command: string;
  warnings: string[];
  assumptions: string[];
}

export interface CorrelationCandidateItem {
  index: number;
  parameterName: string;
  variableName: string;
  sampleValue: string;
  sourceSamplerName: string;
  extractorType: string;
  extractionPattern: string;
  usageCount: number;
  targetSamplerNames: string[];
}

export interface RecordStatus {
  active: boolean;
  mode: '' | 'manual' | 'ai' | string;
  state: string;
  port: number;
  baseUri: string;
  certPath: string;
  jtlPath: string;
  sampleCount: number;
  error: string | null;
  stepNames: string[];
  progress: string[];
}

export interface QuickRepliesResponse {
  replies: Array<QuickReplyItem & { symbol?: string }>;
  sendImmediately: boolean;
}

export interface ConnectorPresetVariable {
  name: string;
  placeholder: string;
  secret: boolean;
  label: string;
  prefix: string;
  userLabel?: string;
}

export interface ConnectorPreset {
  id: string;
  name: string;
  summary: string;
  command: string;
  hint: string;
  helpLabel: string;
  helpUrl: string;
  available: boolean;
  environment: ConnectorPresetVariable[];
}

export interface ConnectorConfigItem {
  id: string;
  name: string;
  command: string;
  enabled: boolean;
  remote: boolean;
  environment: Record<string, string>;
  secretKeys: string[];
  allowedTools: string[] | null;
}

export interface ConnectorsResponse {
  presets: ConnectorPreset[];
  connectors: ConnectorConfigItem[];
  propertiesPath: string;
  savedId?: string;
  removedId?: string;
}

export interface ConnectorTestResult {
  ok: boolean;
  tools?: Array<{ name: string; description: string; readOnly: boolean }>;
  error?: string;
}

export interface FeatherWandSettings {
  streamingEnabled: boolean;
  defaultReviewMode: 'review' | 'auto-edits' | 'full-auto';
  sessionRestore: boolean;
  responseChime: boolean;
  nextStepEnabled: boolean;
  reduceMotion: boolean;
  messageDelivery: 'queue' | 'steer';
  telemetryEnabled: boolean;
  propertiesPath: string;
  saved?: boolean;
  warning?: string;
}
