import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  QuickReplyItem,
  SmokeRunSnapshot,
} from '../../daemon/types';
import type {
  ConfirmCardState,
  QuestionCardState,
  ReviewCardState,
  TranscriptEntry,
} from '../webviewTypes';
import {
  AlertTriangleIcon,
  BrainIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  EditIcon,
  FeatherWandIcon,
  QuickReplySymbol,
  RefreshIcon,
  UndoIcon,
} from './Icons';
import { MarkdownView } from './MarkdownView';
import {
  latencySummary,
  samplerFailureCount,
  samplerLatency,
  smokeFollowUpMessage,
  smokeHasFailures,
  smokeResultLine,
  sortSmokeSamplers,
} from '../lib/smokeLatency';
import { fullTime, relativeTime } from '../lib/messageMeta';
import { describeTool, isDangerousTool, propertyLabel, toolVerb } from '../lib/toolLabels';
import { isWaitingOnUser, visibleSuggestions } from '../lib/transcript';

interface TranscriptViewProps {
  entries: TranscriptEntry[];
  quickReplies: QuickReplyItem[];
  hideFirstSuggestion?: boolean;
  resolveName?: (id: string) => string | undefined;
  onCopy: (text: string) => void;
  onRetry: (entryIndex: number) => void;
  onQuickReply: (message: string) => void;
  onDecideReview: (proposalId: string, selectedIds: string[], acceptForRun: boolean, reject: boolean) => void;
  onUndoReview: (proposalId: string) => void;
  onAnswerQuestion: (
    questionId: string,
    answers: Array<{ selected: string[]; text: string; skipped: boolean }>,
    cancelled: boolean,
  ) => void;
  onDecideConfirm: (confirmId: string, allow: boolean) => void;
  onEdit: (entry: TranscriptEntry) => void;
  onSaveAsPrompt?: (text: string) => void;
}

const MessageHeader: React.FC<{ entry: TranscriptEntry; now: number }> = ({ entry, now }) => (
  <div className="fw-msg-header">
    <span className="fw-msg-sender">
      {entry.role === 'assistant' && <FeatherWandIcon size={16} />}
      {entry.role === 'user' ? 'You' : 'Feather Wand'}
    </span>
    {entry.source && <span className="fw-msg-meta">{entry.source}</span>}
    {entry.createdAt && (
      <time
        className="fw-msg-meta"
        dateTime={new Date(entry.createdAt).toISOString()}
        title={fullTime(entry.createdAt)}
      >
        {relativeTime(entry.createdAt, now)}
      </time>
    )}
  </div>
);

const CopyMessageButton: React.FC<{ text: string; onCopy: (text: string) => void }> = ({ text, onCopy }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="fw-btn fw-btn-ghost fw-btn-sm"
      onClick={() => {
        onCopy(text);
        setCopied(true);
      }}
    >
      {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
};

const fmtMs = (val?: number) => (val === undefined || Number.isNaN(val) ? '-' : `${Math.round(val)} ms`);

const SmokeRunCard: React.FC<{ run: SmokeRunSnapshot; onQuickReply: (message: string) => void }> = ({
  run,
  onQuickReply,
}) => {
  const maxLatency = Math.max(1, ...run.samplers.map(samplerLatency));
  const summary = latencySummary(run);
  const hasErrors = smokeHasFailures(run);

  return (
    <div className="fw-card" role="region" aria-label="Smoke run summary">
      <div className="fw-card-header fw-smoke-card-header">
        <div className="fw-card-title fw-smoke-card-title">
          <span>Smoke run</span>
          <span className="fw-smoke-plan-name">{run.planName || 'Test plan'}</span>
        </div>
        <span className={`fw-smoke-result ${hasErrors ? 'error' : 'success'}`}>
          {smokeResultLine(run)}
        </span>
      </div>
      <div className="fw-card-body">
        <div className="fw-kpi-row">
          <div className="fw-kpi-item">
            <div className="fw-kpi-item-label">Requests</div>
            <div className="fw-kpi-item-value">{run.samples}</div>
          </div>
          {summary.map((item) => (
            <div className="fw-kpi-item" key={item.label}>
              <div className="fw-kpi-item-label">{item.label}</div>
              <div className="fw-kpi-item-value">{fmtMs(item.ms)}</div>
            </div>
          ))}
        </div>

        {run.samplers.length > 0 && (
          <div className="fw-smoke-section">
            <div className="fw-small fw-muted fw-smoke-section-heading">
              By request
            </div>
            <div className="fw-smoke-grid">
              {sortSmokeSamplers(run.samplers).slice(0, 10).map((s, index) => {
                const val = samplerLatency(s);
                const pct = Math.max(4, Math.round((val / maxLatency) * 100));
                const err = samplerFailureCount(s) > 0;
                return (
                  <div key={`${s.label}-${index}`} className="fw-smoke-row">
                    <span className="fw-smoke-label" title={s.label}>
                      {s.label}
                    </span>
                    <progress
                      className={`fw-bar-progress ${err ? 'err' : ''}`}
                      value={pct}
                      max={100}
                      aria-label={`Relative latency for ${s.label}`}
                    />
                    <span className="fw-tabular fw-small fw-smoke-latency">
                      {fmtMs(val)}
                    </span>
                    <span className={`fw-smoke-response ${err ? 'error' : ''}`}>
                      {s.responseCode || '—'}
                    </span>
                    {err && s.firstAssertionMessage && (
                      <span className="fw-smoke-assertion">{s.firstAssertionMessage}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {hasErrors && (
          <button
            type="button"
            className="fw-btn fw-btn-sm fw-smoke-find-why"
            onClick={() => onQuickReply(smokeFollowUpMessage(run))}
          >
            Find out why
          </button>
        )}

        {run.transactions.length > 0 && (
          <div className="fw-smoke-section">
            <div className="fw-small fw-muted fw-smoke-section-heading">
              Transactions
            </div>
            {run.transactions.map((t) => (
              <div key={t.label} className="fw-transaction-row">
                <span>{t.label}</span>
                <span className="fw-tabular fw-muted">
                  {t.samples} runs · {t.failed} failed · {fmtMs(t.latency.p95Ms ?? t.latency.medianMs)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const PlanReviewCard: React.FC<{
  review: ReviewCardState;
  onDecide: (proposalId: string, selectedIds: string[], acceptForRun: boolean, reject: boolean) => void;
  onUndo: (proposalId: string) => void;
}> = ({ review, onDecide, onUndo }) => {
  const allNodeIds = useMemo(
    () => review.request.groups.flatMap((g) => g.nodes.map((n) => n.id)),
    [review.request.groups],
  );
  const [selected, setSelected] = useState<Set<string>>(() => new Set(allNodeIds));

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const statusBadge = () => {
    if (review.status === 'pending') return <span className="fw-badge fw-badge-warn">Review required</span>;
    if (review.status === 'applied')
      return <span className="fw-badge fw-badge-success">Applied ({review.appliedCount ?? 0})</span>;
    if (review.status === 'undone') return <span className="fw-badge">Undone</span>;
    return <span className="fw-badge fw-badge-danger">Rejected</span>;
  };

  return (
    <div className="fw-card" role="region" aria-label="Proposed test plan edits">
      <div className="fw-card-header">
        <div className="fw-card-title">
          <span>Proposed test plan changes</span>
        </div>
        {statusBadge()}
      </div>
      <div className="fw-card-body">
        {review.request.groups.map((group) => (
          <div key={group.id} className="fw-review-group">
            {group.nodes.map((node) => {
              const checked = selected.has(node.id);
              const kind = node.kinds[0] ?? 'CHANGED';
              const kindLabel =
                kind === 'ADDED' ? 'Added' : kind === 'REMOVED' ? 'Removed' : 'Changed';
              const kindClass =
                kind === 'ADDED'
                  ? 'fw-review-kind-added'
                  : kind === 'REMOVED'
                    ? 'fw-review-kind-removed'
                    : 'fw-review-kind-changed';
              return (
                <div key={node.id} className="fw-review-node">
                  <label className={`fw-review-node-head ${review.status === 'pending' ? 'is-pending' : ''}`}>
                    {review.status === 'pending' && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(node.id)}
                      />
                    )}
                    <span className={`fw-review-kind ${kindClass}`}>
                      {kindLabel}
                    </span>
                    <strong className="fw-review-node-name">{node.name || node.type}</strong>
                    <span className="fw-small fw-muted">{node.type}</span>
                  </label>
                  {(node.afterPath || node.beforePath) && (
                    <div className={`fw-small fw-muted fw-review-path ${review.status === 'pending' ? 'has-selection' : ''}`}>
                      {node.afterPath || node.beforePath}
                    </div>
                  )}
                  {node.properties.map((prop) => (
                    <div key={`${node.id}-${prop.name}`} className="fw-diff-prop">
                      <span>{propertyLabel(prop.name)}:</span>
                      <span className={prop.before === null || prop.before === '' ? 'fw-diff-empty' : 'fw-diff-before'}>
                        {prop.before === null || prop.before === '' ? '(empty)' : prop.before}
                      </span>
                      <span>→</span>
                      <span className={prop.after === null || prop.after === '' ? 'fw-diff-empty' : 'fw-diff-after'}>
                        {prop.after === null || prop.after === '' ? '(empty)' : prop.after}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="fw-card-footer">
        {review.status === 'pending' ? (
          <>
            <button
              type="button"
              className="fw-btn fw-btn-danger"
              onClick={() => onDecide(review.request.proposalId, [], false, true)}
            >
              Reject
            </button>
            <button
              type="button"
              className="fw-btn"
              onClick={() => onDecide(review.request.proposalId, allNodeIds, true, false)}
            >
              Accept all for run
            </button>
            <button
              type="button"
              className="fw-btn fw-btn-primary"
              disabled={selected.size === 0}
              onClick={() => onDecide(review.request.proposalId, Array.from(selected), false, false)}
            >
              Accept selected ({selected.size})
            </button>
          </>
        ) : review.status === 'applied' && review.canUndo ? (
          <button
            type="button"
            className="fw-btn"
            onClick={() => onUndo(review.request.proposalId)}
          >
            <UndoIcon size={12} />
            <span>Undo edits</span>
          </button>
        ) : null}
      </div>
    </div>
  );
};

const QuestionCard: React.FC<{
  state: QuestionCardState;
  onAnswer: TranscriptViewProps['onAnswerQuestion'];
}> = ({ state, onAnswer }) => {
  const [selections, setSelections] = useState<string[][]>(() =>
    state.request.questions.map(() => []),
  );
  const [texts, setTexts] = useState<string[]>(() =>
    state.request.questions.map(() => ''),
  );

  const toggleOption = (qIdx: number, opt: string, allowMultiple: boolean) => {
    setSelections((prev) =>
      prev.map((row, i) => {
        if (i !== qIdx) return row;
        if (!allowMultiple) return row.includes(opt) ? [] : [opt];
        return row.includes(opt) ? row.filter((v) => v !== opt) : [...row, opt];
      }),
    );
  };

  return (
    <div className="fw-card" role="region" aria-label="Agent question">
      <div className="fw-card-header">
        <div className="fw-card-title">
          <AlertTriangleIcon size={14} />
          <span>Input requested</span>
        </div>
        <span className="fw-badge">
          {state.status === 'pending' ? 'Waiting' : state.status === 'answered' ? 'Answered' : 'Skipped'}
        </span>
      </div>
      <div className="fw-card-body">
        {state.request.questions.map((q, qIdx) => (
          <div key={`${state.request.questionId}-${qIdx}`} className="fw-question-item">
            <div className="fw-question-text">{q.question}</div>
            {q.options.length > 0 && (
              <div className="fw-question-options">
                {q.options.map((opt) => {
                  const chosen = selections[qIdx]?.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={state.status !== 'pending'}
                      className={`fw-chip ${chosen ? 'fw-btn-primary' : ''}`}
                      onClick={() => toggleOption(qIdx, opt, q.allowMultiple)}
                    >
                      {chosen && <CheckIcon size={11} />}
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {q.allowFreeText && state.status === 'pending' && (
              <input
                type="text"
                className="fw-input"
                placeholder="Type an answer..."
                value={texts[qIdx] ?? ''}
                onChange={(e) =>
                  setTexts((prev) => prev.map((t, i) => (i === qIdx ? e.target.value : t)))
                }
              />
            )}
          </div>
        ))}
      </div>
      {state.status === 'pending' && (
        <div className="fw-card-footer">
          <button
            type="button"
            className="fw-btn"
            onClick={() => onAnswer(state.request.questionId, [], true)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="fw-btn fw-btn-primary"
            onClick={() =>
              onAnswer(
                state.request.questionId,
                state.request.questions.map((_, i) => ({
                  selected: selections[i] ?? [],
                  text: texts[i] ?? '',
                  skipped: (selections[i]?.length ?? 0) === 0 && !(texts[i] ?? '').trim(),
                })),
                false,
              )
            }
          >
            Submit
          </button>
        </div>
      )}
    </div>
  );
};

const ConfirmCard: React.FC<{
  state: ConfirmCardState;
  onDecide: (confirmId: string, allow: boolean) => void;
  resolveName?: (id: string) => string | undefined;
}> = ({ state, onDecide, resolveName }) => {
  const title = `${describeTool(state.request.toolName, state.request.arguments, resolveName)}?`;
  const dangerous = isDangerousTool(state.request.toolName);

  return (
    <div className="fw-card" role="region" aria-label={title}>
      <div className="fw-card-header">
        <div className="fw-card-title">
          <AlertTriangleIcon size={14} />
          <span>{title}</span>
        </div>
      </div>
      <div className="fw-card-footer">
        {state.status === 'pending' ? (
          <>
            <button
              type="button"
              className="fw-btn"
              onClick={() => onDecide(state.request.confirmId, false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`fw-btn ${dangerous ? 'fw-btn-danger' : 'fw-btn-primary'}`}
              onClick={() => onDecide(state.request.confirmId, true)}
            >
              {toolVerb(state.request.toolName)}
            </button>
          </>
        ) : (
          <span className="fw-small fw-muted">{state.status === 'allowed' ? 'Done' : 'Cancelled'}</span>
        )}
      </div>
    </div>
  );
};

export const TranscriptView: React.FC<TranscriptViewProps> = ({
  entries,
  quickReplies,
  hideFirstSuggestion = false,
  resolveName,
  onCopy,
  onRetry,
  onQuickReply,
  onDecideReview,
  onUndoReview,
  onAnswerQuestion,
  onDecideConfirm,
  onEdit,
  onSaveAsPrompt,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [openThoughts, setOpenThoughts] = useState<Set<string>>(() => new Set());
  const [openTools, setOpenTools] = useState<Set<string>>(() => new Set());
  const [openToolOutputs, setOpenToolOutputs] = useState<Set<string>>(() => new Set());
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [entries.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [entries.length, entries[entries.length - 1]?.text, entries[entries.length - 1]?.tools?.length]);

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  let lastAssistantIndex = -1;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].role === 'assistant') {
      lastAssistantIndex = i;
      break;
    }
  }

  return (
    <div className="fw-transcript-inner">
      {entries.map((entry, idx) => {
        if (entry.role === 'user') {
          return (
            <div key={entry.id} className="fw-msg-user-wrap">
              <div className="fw-msg-user">
                <MessageHeader entry={entry} now={now} />
                <div className="fw-msg-user-text">{entry.text}</div>
              </div>
              <div className="fw-msg-actions">
                {!entry.fixPrompt && (
                  <button
                    type="button"
                    className="fw-btn fw-btn-ghost fw-btn-sm"
                    title="Load this prompt back into the message box"
                    onClick={() => onEdit(entry)}
                  >
                    <EditIcon size={12} />
                    <span>Edit</span>
                  </button>
                )}
                {onSaveAsPrompt && (
                  <button
                    type="button"
                    className="fw-btn fw-btn-ghost fw-btn-sm"
                    onClick={() => onSaveAsPrompt(entry.text)}
                  >
                    <span>Save prompt</span>
                  </button>
                )}
                <CopyMessageButton text={entry.text} onCopy={onCopy} />
              </div>
            </div>
          );
        }

        const thoughtsExpanded = openThoughts.has(entry.id);
        const toolsExpanded = openTools.has(entry.id);
        const isLastAssistant = idx === lastAssistantIndex;
        const tools = entry.tools ?? [];
        const toolActivityLabel = tools.some((tool) => tool.status === 'running')
          ? 'Working…'
          : `Used ${tools.length} tool${tools.length === 1 ? '' : 's'}`;
        const suggestionReplies = visibleSuggestions(entry.suggestions, hideFirstSuggestion)
          .map((suggestion) => ({ label: suggestion, message: suggestion }));

        return (
          <div key={entry.id} className="fw-msg-assistant">
            <MessageHeader entry={entry} now={now} />
            {entry.reasoning && (
              <div className="fw-drawer">
                <button
                  type="button"
                  className="fw-drawer-toggle"
                  onClick={() => toggleSet(setOpenThoughts, entry.id)}
                >
                  <span className="fw-drawer-label">
                    <BrainIcon size={13} />
                    <span>Thoughts</span>
                  </span>
                  {thoughtsExpanded ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
                </button>
                {thoughtsExpanded && <div className="fw-drawer-body">{entry.reasoning}</div>}
              </div>
            )}

            {(entry.triageNotice || tools.length > 0) && (
              <div className="fw-drawer">
                <button
                  type="button"
                  className="fw-drawer-toggle"
                  onClick={() => toggleSet(setOpenTools, entry.id)}
                >
                  <span className="fw-drawer-label">
                    <span>{toolActivityLabel}</span>
                  </span>
                  {toolsExpanded ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
                </button>
                {toolsExpanded && (
                  <div className="fw-drawer-body fw-tool-drawer-body">
                    {tools.map((tool) => {
                      const outputKey = `${entry.id}:${tool.id}`;
                      const outputId = `fw-tool-output-${entry.id}-${tool.id}`;
                      const outputShown = openToolOutputs.has(outputKey);
                      return (
                        <div key={tool.id} className="fw-tool-row">
                          <div className="fw-tool-copy">
                            <div className="fw-tool-name">
                              {describeTool(tool.name, tool.arguments, resolveName)}
                            </div>
                            {tool.progress && <div className="fw-small fw-muted">{tool.progress}</div>}
                            {tool.content && (
                              <>
                                <button
                                  type="button"
                                  className="fw-tool-output-toggle"
                                  aria-expanded={outputShown}
                                  aria-controls={outputId}
                                  onClick={() => toggleSet(setOpenToolOutputs, outputKey)}
                                >
                                  {outputShown ? 'Hide output' : 'Show output'}
                                </button>
                                {outputShown && (
                                  <div id={outputId} className="fw-tool-output">
                                    {tool.content}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                          {tool.status === 'running' && (
                            <span className="fw-tool-status-running">Running…</span>
                          )}
                          {tool.status === 'error' && (
                            <span className="fw-tool-status-error">Failed</span>
                          )}
                        </div>
                      );
                    })}
                    {entry.triageNotice && (
                      <div className="fw-small fw-triage-notice">
                        {entry.triageNotice}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {entry.smokeRun && <SmokeRunCard run={entry.smokeRun} onQuickReply={onQuickReply} />}
            {entry.review && (
              <PlanReviewCard review={entry.review} onDecide={onDecideReview} onUndo={onUndoReview} />
            )}
            {entry.question && <QuestionCard state={entry.question} onAnswer={onAnswerQuestion} />}
            {entry.confirm && (
              <ConfirmCard state={entry.confirm} onDecide={onDecideConfirm} resolveName={resolveName} />
            )}

            {entry.text ? (
              <MarkdownView text={entry.text} onCopy={onCopy} />
            ) : entry.streaming && !isWaitingOnUser(entry) ? (
              <div className="fw-small fw-muted">Thinking...</div>
            ) : null}

            {entry.error && !entry.text.includes(entry.error) && (
              <div className="fw-banner fw-banner-error fw-message-error">
                <span>{entry.error}</span>
              </div>
            )}

            {!entry.streaming && (entry.text || entry.error) && (
              <div className="fw-msg-actions">
                {entry.text && <CopyMessageButton text={entry.text} onCopy={onCopy} />}
                <button
                  type="button"
                  className="fw-btn fw-btn-ghost fw-btn-sm"
                  onClick={() => onRetry(idx)}
                >
                  <RefreshIcon size={12} />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {!entry.streaming && isLastAssistant && suggestionReplies.length > 0 && (
              <div className="fw-quick-replies">
                {suggestionReplies.map((chip) => (
                  <button
                    key={`suggestion:${chip.label}`}
                    type="button"
                    className="fw-chip"
                    onClick={() => onQuickReply(chip.message)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}
            {!entry.streaming && isLastAssistant && quickReplies.length > 0 && (
              <div className="fw-quick-replies fw-quick-reply-strip">
                {quickReplies.map((chip) => (
                  <button
                    key={`quick-reply:${chip.label}`}
                    type="button"
                    className="fw-chip"
                    title={chip.message}
                    onClick={() => onQuickReply(chip.message)}
                  >
                    <QuickReplySymbol symbol={chip.symbol ?? chip.icon} size={12} />
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
};
