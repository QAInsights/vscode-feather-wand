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
  ActivityIcon,
  AlertTriangleIcon,
  BrainIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  RefreshIcon,
  ShieldCheckIcon,
  TerminalIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  UndoIcon,
} from './Icons';
import { MarkdownView } from './MarkdownView';

interface TranscriptViewProps {
  entries: TranscriptEntry[];
  quickReplies: QuickReplyItem[];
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
  onSaveAsPrompt?: (text: string) => void;
}

const fmtMs = (val?: number) => (val === undefined || Number.isNaN(val) ? '-' : `${Math.round(val)} ms`);

const SmokeRunCard: React.FC<{ run: SmokeRunSnapshot }> = ({ run }) => {
  const errPct = (run.errorRate * 100).toFixed(1);
  const maxLatency = Math.max(
    1,
    ...run.samplers.map((s) => s.latency.p95Ms ?? s.latency.maxMs ?? s.latency.medianMs ?? 0),
  );
  const hasErrors = run.jmeterErrors > 0 || run.softFailures > 0 || run.hasTransactionFailures;

  return (
    <div className="fw-card" role="region" aria-label="Smoke run summary">
      <div className="fw-card-header">
        <div className="fw-card-title">
          <ActivityIcon size={14} />
          <span>Smoke run · {run.planName || 'Test plan'}</span>
        </div>
        <span className={`fw-badge fw-tabular ${hasErrors ? 'fw-badge-danger' : 'fw-badge-success'}`}>
          {hasErrors ? `${errPct}% errors` : '0.0% errors'}
        </span>
      </div>
      <div className="fw-card-body">
        <div className="fw-kpi-grid">
          <div className="fw-kpi">
            <div className="fw-kpi-label">Samples</div>
            <div className="fw-kpi-val">{run.samples}</div>
          </div>
          <div className="fw-kpi">
            <div className="fw-kpi-label">p50</div>
            <div className="fw-kpi-val">{fmtMs(run.latency.p50Ms ?? run.latency.medianMs)}</div>
          </div>
          <div className="fw-kpi">
            <div className="fw-kpi-label">p95</div>
            <div className="fw-kpi-val">{fmtMs(run.latency.p95Ms)}</div>
          </div>
          <div className="fw-kpi">
            <div className="fw-kpi-label">p99</div>
            <div className="fw-kpi-val">{fmtMs(run.latency.p99Ms ?? run.latency.maxMs)}</div>
          </div>
        </div>

        {run.samplers.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <div className="fw-small fw-muted" style={{ fontWeight: 600 }}>
              Samplers
            </div>
            {run.samplers.slice(0, 10).map((s) => {
              const val = s.latency.p95Ms ?? s.latency.medianMs ?? s.latency.maxMs ?? 0;
              const pct = Math.max(4, Math.round((val / maxLatency) * 100));
              const err = s.jmeterErrors > 0 || s.softFailures > 0;
              return (
                <div key={s.label} className="fw-bar-row">
                  <span
                    title={s.firstAssertionMessage || s.label}
                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {s.label}
                  </span>
                  <div className="fw-bar-track">
                    <div className={`fw-bar-fill ${err ? 'err' : ''}`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="fw-tabular fw-small">
                    {fmtMs(val)} {s.responseCode ? `· ${s.responseCode}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {run.topFailures.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div className="fw-small" style={{ color: 'var(--fw-danger)', fontWeight: 600 }}>
              Top failures
            </div>
            {run.topFailures.slice(0, 5).map((f) => (
              <div key={`${f.label}-${f.responseCode}`} className="fw-small fw-tabular">
                {f.label} · {f.responseCode || 'ERR'} · {f.firstAssertionMessage || `${f.jmeterErrors + f.softFailures} failed`}
              </div>
            ))}
          </div>
        )}

        {run.transactions.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div className="fw-small fw-muted" style={{ fontWeight: 600 }}>
              Transactions
            </div>
            {run.transactions.map((t) => (
              <div
                key={t.label}
                style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '11.5px' }}
              >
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
          <ShieldCheckIcon size={14} />
          <span>Proposed test plan changes</span>
        </div>
        {statusBadge()}
      </div>
      <div className="fw-card-body">
        {review.request.groups.map((group) => (
          <div key={group.id} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {group.nodes.map((node) => {
              const checked = selected.has(node.id);
              const kind = node.kinds[0] ?? 'CHANGED';
              const badgeCls =
                kind === 'ADDED'
                  ? 'fw-badge fw-badge-success'
                  : kind === 'REMOVED'
                    ? 'fw-badge fw-badge-danger'
                    : 'fw-badge fw-badge-warn';
              return (
                <div key={node.id} className="fw-review-node">
                  <label className="fw-review-node-head" style={{ cursor: review.status === 'pending' ? 'pointer' : 'default' }}>
                    {review.status === 'pending' && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(node.id)}
                      />
                    )}
                    <span className={badgeCls} style={{ fontSize: '9.5px', padding: '1px 5px' }}>
                      {kind}
                    </span>
                    <strong style={{ fontSize: '12px' }}>{node.name || node.type}</strong>
                    <span className="fw-small fw-muted">{node.type}</span>
                  </label>
                  {(node.afterPath || node.beforePath) && (
                    <div className="fw-small fw-muted" style={{ paddingLeft: review.status === 'pending' ? '22px' : '0' }}>
                      {node.afterPath || node.beforePath}
                    </div>
                  )}
                  {node.properties.map((prop) => (
                    <div key={`${node.id}-${prop.name}`} className="fw-diff-prop">
                      <span>{prop.name}:</span>
                      {prop.before !== null && <span className="fw-diff-before">{prop.before}</span>}
                      <span>-&gt;</span>
                      {prop.after !== null && <span className="fw-diff-after">{prop.after}</span>}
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
          <div key={`${state.request.questionId}-${qIdx}`} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ fontWeight: 500 }}>{q.question}</div>
            {q.options.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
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
}> = ({ state, onDecide }) => (
  <div className="fw-card" role="region" aria-label="Confirm destructive action">
    <div className="fw-card-header">
      <div className="fw-card-title">
        <AlertTriangleIcon size={14} />
        <span>Confirm action: {state.request.toolName}</span>
      </div>
      <span className="fw-badge">
        {state.status === 'pending' ? 'Confirmation needed' : state.status === 'allowed' ? 'Allowed' : 'Denied'}
      </span>
    </div>
    <div className="fw-card-body">
      <pre style={{ margin: 0, fontFamily: 'var(--fw-mono)', fontSize: '11.5px', overflowX: 'auto' }}>
        {JSON.stringify(state.request.arguments, null, 2)}
      </pre>
    </div>
    {state.status === 'pending' && (
      <div className="fw-card-footer">
        <button type="button" className="fw-btn fw-btn-danger" onClick={() => onDecide(state.request.confirmId, false)}>
          Deny
        </button>
        <button type="button" className="fw-btn fw-btn-primary" onClick={() => onDecide(state.request.confirmId, true)}>
          Allow
        </button>
      </div>
    )}
  </div>
);

export const TranscriptView: React.FC<TranscriptViewProps> = ({
  entries,
  quickReplies,
  onCopy,
  onRetry,
  onQuickReply,
  onDecideReview,
  onUndoReview,
  onAnswerQuestion,
  onDecideConfirm,
  onSaveAsPrompt,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [openThoughts, setOpenThoughts] = useState<Set<string>>(() => new Set());
  const [openTools, setOpenTools] = useState<Set<string>>(() => new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down' | undefined>>({});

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
            <div key={entry.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px' }}>
              <div className="fw-msg-user">{entry.text}</div>
              {onSaveAsPrompt && (
                <button
                  type="button"
                  className="fw-btn fw-btn-ghost fw-btn-sm"
                  style={{ fontSize: '11px', opacity: 0.75 }}
                  onClick={() => onSaveAsPrompt(entry.text)}
                >
                  <span>Save prompt</span>
                </button>
              )}
            </div>
          );
        }

        const thoughtsExpanded = openThoughts.has(entry.id);
        const toolsExpanded = openTools.has(entry.id);
        const isLastAssistant = idx === lastAssistantIndex;

        return (
          <div key={entry.id} className="fw-msg-assistant">
            {entry.reasoning && (
              <div className="fw-drawer">
                <button
                  type="button"
                  className="fw-drawer-toggle"
                  onClick={() => toggleSet(setOpenThoughts, entry.id)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <BrainIcon size={13} />
                    <span>Thoughts</span>
                  </span>
                  {thoughtsExpanded ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
                </button>
                {thoughtsExpanded && <div className="fw-drawer-body">{entry.reasoning}</div>}
              </div>
            )}

            {(entry.routingNotice || entry.triageNotice || (entry.tools && entry.tools.length > 0)) && (
              <div className="fw-drawer">
                <button
                  type="button"
                  className="fw-drawer-toggle"
                  onClick={() => toggleSet(setOpenTools, entry.id)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <TerminalIcon size={13} />
                    <span>
                      Tool activity
                      {entry.tools?.length ? ` (${entry.tools.length})` : ''}
                    </span>
                  </span>
                  {toolsExpanded ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
                </button>
                {toolsExpanded && (
                  <div className="fw-drawer-body" style={{ whiteSpace: 'normal' }}>
                    {entry.routingNotice && (
                      <div className="fw-small fw-muted" style={{ marginBottom: '6px' }}>
                        {entry.routingNotice}
                      </div>
                    )}
                    {entry.tools?.map((tool) => (
                      <div key={tool.id} className="fw-tool-row">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="fw-tool-name">{tool.name}</div>
                          {tool.progress && <div className="fw-small fw-muted">{tool.progress}</div>}
                          {tool.content && (
                            <div
                              className="fw-small fw-muted"
                              style={{
                                marginTop: '2px',
                                maxHeight: '90px',
                                overflowY: 'auto',
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {tool.content}
                            </div>
                          )}
                        </div>
                        <span
                          className={`fw-badge ${
                            tool.status === 'error'
                              ? 'fw-badge-danger'
                              : tool.status === 'ok'
                                ? 'fw-badge-success'
                                : 'fw-badge-info'
                          }`}
                        >
                          {tool.status === 'running' ? 'Running' : tool.status === 'ok' ? 'Done' : 'Error'}
                        </span>
                      </div>
                    ))}
                    {entry.triageNotice && (
                      <div className="fw-small" style={{ marginTop: '6px' }}>
                        {entry.triageNotice}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {entry.smokeRun && <SmokeRunCard run={entry.smokeRun} />}
            {entry.review && (
              <PlanReviewCard review={entry.review} onDecide={onDecideReview} onUndo={onUndoReview} />
            )}
            {entry.question && <QuestionCard state={entry.question} onAnswer={onAnswerQuestion} />}
            {entry.confirm && <ConfirmCard state={entry.confirm} onDecide={onDecideConfirm} />}

            {entry.text ? (
              <MarkdownView text={entry.text} onCopy={onCopy} />
            ) : entry.streaming ? (
              <div className="fw-small fw-muted">Thinking...</div>
            ) : null}

            {entry.error && !entry.text.includes(entry.error) && (
              <div className="fw-banner fw-banner-error" style={{ borderRadius: 'var(--fw-radius-sm)' }}>
                <span>{entry.error}</span>
              </div>
            )}

            {!entry.streaming && (entry.text || entry.error) && (
              <div className="fw-msg-actions">
                {entry.text && (
                  <button
                    type="button"
                    className="fw-btn fw-btn-ghost fw-btn-sm"
                    onClick={() => {
                      onCopy(entry.text);
                      setCopiedId(entry.id);
                      window.setTimeout(() => setCopiedId(null), 1500);
                    }}
                  >
                    {copiedId === entry.id ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
                    <span>{copiedId === entry.id ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="fw-btn fw-btn-ghost fw-btn-sm"
                  onClick={() => onRetry(idx)}
                >
                  <RefreshIcon size={12} />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  className={`fw-icon-btn ${feedback[entry.id] === 'up' ? 'active' : ''}`}
                  title="Helpful response"
                  aria-label="Helpful response"
                  aria-pressed={feedback[entry.id] === 'up'}
                  onClick={() =>
                    setFeedback((prev) => ({
                      ...prev,
                      [entry.id]: prev[entry.id] === 'up' ? undefined : 'up',
                    }))
                  }
                >
                  <ThumbsUpIcon size={12} />
                </button>
                <button
                  type="button"
                  className={`fw-icon-btn ${feedback[entry.id] === 'down' ? 'active' : ''}`}
                  title="Needs improvement"
                  aria-label="Needs improvement"
                  aria-pressed={feedback[entry.id] === 'down'}
                  onClick={() =>
                    setFeedback((prev) => ({
                      ...prev,
                      [entry.id]: prev[entry.id] === 'down' ? undefined : 'down',
                    }))
                  }
                >
                  <ThumbsDownIcon size={12} />
                </button>
              </div>
            )}

            {!entry.streaming && isLastAssistant && (
              <div className="fw-quick-replies">
                {(entry.suggestions && entry.suggestions.length > 0
                  ? entry.suggestions.map((s) => ({ icon: 'suggestion', label: s, message: s }))
                  : quickReplies
                ).map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className="fw-chip"
                    onClick={() => onQuickReply(chip.message)}
                  >
                    {chip.label}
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
