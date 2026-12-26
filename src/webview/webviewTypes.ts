import type { ElementMention } from './lib/planPeek';
import type {
  ConfirmRequest,
  QuestionRequest,
  ReviewRequest,
  SmokeRunSnapshot,
} from '../daemon/types';

export interface ToolActivityItem {
  id: string;
  name: string;
  arguments?: Record<string, unknown>;
  status: 'running' | 'ok' | 'error';
  content?: string;
  progress?: string;
}

export interface ReviewCardState {
  request: ReviewRequest;
  status: 'pending' | 'applied' | 'rejected' | 'skipped' | 'undone';
  appliedCount?: number;
  canUndo?: boolean;
}

export interface QuestionCardState {
  request: QuestionRequest;
  status: 'pending' | 'answered' | 'cancelled';
}

export interface ConfirmCardState {
  request: ConfirmRequest;
  status: 'pending' | 'allowed' | 'denied';
}

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt?: number;
  /** Model and mode that produced a reply. Unknown for replies loaded from history. */
  source?: string;
  /** Elements the message refers to, so an edited copy still means the same ones. */
  mentions?: ElementMention[];
  /** What was sent for a Fix with AI request, when it differs from the shown text. */
  fixPrompt?: string;
  turnId?: string;
  streaming?: boolean;
  error?: string;
  reasoning?: string;
  routingNotice?: string;
  triageNotice?: string;
  tools?: ToolActivityItem[];
  suggestions?: string[];
  review?: ReviewCardState;
  question?: QuestionCardState;
  confirm?: ConfirmCardState;
  smokeRun?: SmokeRunSnapshot;
}

export interface PendingAttachment {
  id: string;
  fileName: string;
  size: number;
  mode: string;
}

export interface PreflightFinding {
  severity: string;
  title: string;
  detail: string;
  elementPath: string;
}

export type ReviewMode = 'review' | 'auto-edits' | 'full-auto';
export type ChatMode = 'chat' | 'agent';
