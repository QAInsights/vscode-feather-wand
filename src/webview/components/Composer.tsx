import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ModelInfo, PromptItem, UsageSnapshot } from '../../daemon/types';
import {
  clampComposerHeight,
  composerMaxHeight,
  COMPOSER_AUTO_MAX_HEIGHT,
  COMPOSER_MIN_HEIGHT,
} from '../lib/composerHeight';
import { applyMention, cycleIndex, findMentionQuery } from '../lib/mentions';
import type { QueuedMessage } from '../lib/queuedMessage';
import type { ChatMode, PendingAttachment, ReviewMode } from '../webviewTypes';
import { ProviderLogo } from './ProviderLogo';
import {
  BrainIcon,
  ChevronDownIcon,
  CloseIcon,
  PaperclipIcon,
  SendIcon,
  StopIcon,
} from './Icons';

interface ComposerProps {
  busy: boolean;
  runtimeReady: boolean;
  /** Messages can be written now and are sent once JMeter is ready. */
  canQueue: boolean;
  mode: ChatMode;
  reviewMode: ReviewMode;
  selectedModel: ModelInfo | null;
  thinkingEnabled: boolean;
  thinkingEffort: string;
  usage: UsageSnapshot | null;
  attachments: PendingAttachment[];
  prompts: PromptItem[];
  suggestion: string;
  onDraftEmptyChange?: (empty: boolean) => void;
  /** Text to add to the draft; `inline` keeps it on the current line and focuses the composer. */
  externalDraft?: { id: number; text: string; inline?: boolean; focus?: boolean } | null;
  height: number | null;
  onHeightChange: (height: number | null) => void;
  queuedMessage?: QueuedMessage | null;
  restoreDraft?: { text: string; nonce: number } | null;
  onEditQueued?: () => void;
  onRemoveQueued?: () => void;
  onModeChange: (mode: ChatMode) => void;
  onReviewModeChange: (mode: ReviewMode) => void;
  onOpenModelPicker: () => void;
  onUpdateReasoning: (enabled: boolean, effort: string) => void;
  onPickAttachment: () => void;
  onPasteImage: (fileName: string, mimeType: string, base64: string) => void;
  onRemoveAttachment: (id: string) => void;
  onSend: (message: string) => void;
  onStop: () => void;
}

const BUILTIN_COMMANDS = [
  { cmd: '@sla ', desc: 'Add duration or status assertions (e.g. @sla p95 < 500ms, status 2xx)' },
  { cmd: '@load ', desc: 'Calculate threads, ramp-up, and hold time (e.g. @load 200 rps for 15m)' },
  { cmd: '@usage', desc: 'Show session token usage and estimated cost' },
  { cmd: '@this', desc: 'Include the currently selected element in context' },
  { cmd: '@testplan', desc: 'Include the full active test plan outline' },
];

const TOKEN_METER_MIN_WIDTH = 900;

interface AtMatch {
  cmd: string;
  desc: string;
  insert: string;
}

const mentionOptionId = (cmd: string) => `fw-at-item-${encodeURIComponent(cmd)}`;

export const Composer: React.FC<ComposerProps> = ({
  busy,
  runtimeReady,
  canQueue,
  mode,
  reviewMode,
  selectedModel,
  thinkingEnabled,
  thinkingEffort,
  usage,
  attachments,
  prompts,
  suggestion,
  onDraftEmptyChange,
  externalDraft,
  height,
  onHeightChange,
  queuedMessage,
  restoreDraft,
  onEditQueued,
  onRemoveQueued,
  onModeChange,
  onReviewModeChange,
  onOpenModelPicker,
  onUpdateReasoning,
  onPickAttachment,
  onPasteImage,
  onRemoveAttachment,
  onSend,
  onStop,
}) => {
  const [text, setText] = useState('');
  const draftEmpty = text === '';
  const [caret, setCaret] = useState(0);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const [dismissedMentionKey, setDismissedMentionKey] = useState<string | null>(null);
  const [isNarrow, setIsNarrow] = useState(false);
  const [showTokenMeter, setShowTokenMeter] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState(COMPOSER_MIN_HEIGHT);
  const [atPopoverMaxHeight, setAtPopoverMaxHeight] = useState(240);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const composerWrapRef = useRef<HTMLDivElement | null>(null);
  const suppressedQueryResetRef = useRef<string | null | undefined>(undefined);
  const resizeDragRef = useRef<{
    pointerId: number;
    startY: number;
    startHeight: number;
    height: number;
  } | null>(null);
  const autoFocusedRef = useRef(false);
  const mentionQuery = useMemo(() => findMentionQuery(text, caret), [text, caret]);
  const mentionQueryKey = mentionQuery ? `${mentionQuery.start}:${mentionQuery.query}` : null;
  const atPopoverHeight = Math.max(48, Math.floor(atPopoverMaxHeight / 16) * 16);

  useEffect(() => {
    onDraftEmptyChange?.(draftEmpty);
  }, [draftEmpty, onDraftEmptyChange]);

  useLayoutEffect(() => {
    const wrapper = composerWrapRef.current;
    if (!wrapper || typeof ResizeObserver === 'undefined') return;

    const update = () => {
      const width = wrapper.getBoundingClientRect().width;
      setIsNarrow(width <= 520);
      setShowTokenMeter(width >= TOKEN_METER_MIN_WIDTH);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if ((runtimeReady || canQueue) && !autoFocusedRef.current) {
      autoFocusedRef.current = true;
      textareaRef.current?.focus();
    }
  }, [runtimeReady, canQueue]);

  React.useEffect(() => {
    if (externalDraft && externalDraft.text) {
      const nextText = text.trim()
        ? `${text.trimEnd()}${externalDraft.inline ? ' ' : '\n'}${externalDraft.text}`
        : externalDraft.text;
      setText(nextText);
      setCaret(nextText.length);
      if (externalDraft.inline || externalDraft.focus) {
        window.requestAnimationFrame(() => {
          textareaRef.current?.focus();
          textareaRef.current?.setSelectionRange(nextText.length, nextText.length);
        });
      }
    }
  }, [externalDraft]);

  useEffect(() => {
    setActiveMentionIndex(0);
    if (suppressedQueryResetRef.current === mentionQueryKey) {
      setDismissedMentionKey(mentionQueryKey);
    } else {
      setDismissedMentionKey(null);
    }
    suppressedQueryResetRef.current = undefined;
  }, [mentionQueryKey]);

  useLayoutEffect(() => {
    const updateHeight = () => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      if (height === null) {
        textarea.style.height = 'auto';
        const empty = text.length === 0;
        const maximum = Math.min(COMPOSER_AUTO_MAX_HEIGHT, composerMaxHeight(window.innerHeight));
        const next = empty
          ? COMPOSER_MIN_HEIGHT
          : Math.min(maximum, Math.max(COMPOSER_MIN_HEIGHT, textarea.scrollHeight));
        textarea.style.height = `${next}px`;
        textarea.style.overflowY = empty ? 'hidden' : 'auto';
        setMeasuredHeight((current) => (current === next ? current : next));
        return;
      }

      textarea.style.height = `${height}px`;
      textarea.style.overflowY = 'auto';
      setMeasuredHeight((current) => (current === height ? current : height));
    };

    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [height, text]);

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    event.preventDefault();
    const startHeight = textarea.offsetHeight;
    resizeDragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight,
      height: startHeight,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragHeight(startHeight);
    setIsResizing(true);
  };

  const handleResizePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const next = clampComposerHeight(drag.startHeight + (drag.startY - event.clientY), window.innerHeight);
    drag.height = next;
    setDragHeight(next);
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = `${next}px`;
      textarea.style.overflowY = 'auto';
    }
    setMeasuredHeight((current) => (current === next ? current : next));
  };

  const finishResize = () => {
    const drag = resizeDragRef.current;
    if (!drag) return;
    resizeDragRef.current = null;
    setDragHeight(null);
    setIsResizing(false);
    onHeightChange(drag.height);
  };

  const handleResizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onHeightChange(null);
      return;
    }

    const current = height ?? textareaRef.current?.offsetHeight ?? measuredHeight;
    const maximum = composerMaxHeight(window.innerHeight);
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowUp':
        next = current + 16;
        break;
      case 'ArrowDown':
        next = current - 16;
        break;
      case 'Home':
        next = COMPOSER_MIN_HEIGHT;
        break;
      case 'End':
        next = maximum;
        break;
      default:
        return;
    }
    event.preventDefault();
    onHeightChange(clampComposerHeight(next, window.innerHeight));
  };

  const resetHeight = () => onHeightChange(null);

  React.useEffect(() => {
    if (!restoreDraft?.text) return;
    const nextText = text.trim() ? `${restoreDraft.text}\n\n${text}` : restoreDraft.text;
    setText(nextText);
    setCaret(nextText.length);
  }, [restoreDraft]);
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items || !runtimeReady) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const mimeType = item.type || 'image/png';
        const file = item.getAsFile();
        if (!file) continue;
        const resolvedMime = file.type || mimeType;
        const fileName = file.name;
        e.preventDefault();
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result ?? '');
          const comma = dataUrl.indexOf(',');
          if (comma >= 0) {
            const ext = resolvedMime.split('/')[1] || 'png';
            onPasteImage(fileName || `pasted-image.${ext}`, resolvedMime, dataUrl.slice(comma + 1));
          }
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  };

  const atMatches = useMemo<AtMatch[]>(() => {
    if (!mentionQuery) return [];
    const query = mentionQuery.query.toLowerCase();
    const promptEntries: AtMatch[] = prompts.map((p) => ({
      cmd: `@prompts ${p.name}`,
      desc: p.preview || (p.builtin ? 'Built-in prompt' : 'Custom prompt'),
      insert: p.body,
    }));
    return [
      ...BUILTIN_COMMANDS.map((c) => ({ ...c, insert: c.cmd })),
      ...promptEntries,
    ].filter((item) => item.cmd.toLowerCase().startsWith(query) || query === '@');
  }, [mentionQuery, prompts]);
  const visibleAtMatches = atMatches.slice(0, 10);
  const mentionMenuOpen =
    Boolean(mentionQuery) &&
    visibleAtMatches.length > 0 &&
    dismissedMentionKey !== mentionQueryKey;
  const activeMention = visibleAtMatches[activeMentionIndex] ?? visibleAtMatches[0];

  useEffect(() => {
    if (!mentionMenuOpen || !activeMention) return;
    document.getElementById(mentionOptionId(activeMention.cmd))?.scrollIntoView?.({ block: 'nearest' });
  }, [activeMention, mentionMenuOpen]);

  useLayoutEffect(() => {
    if (!mentionMenuOpen) return;

    const updatePopoverMaxHeight = () => {
      const composer = composerRef.current;
      if (!composer) return;
      const center = composer.closest<HTMLElement>('.fw-center');
      const composerTop = composer.getBoundingClientRect().top;
      const centerTop = center?.getBoundingClientRect().top ?? 0;
      const available = composerTop - centerTop - 12;
      setAtPopoverMaxHeight(Math.max(48, Math.min(240, available)));
    };

    updatePopoverMaxHeight();
    window.addEventListener('resize', updatePopoverMaxHeight);
    return () => window.removeEventListener('resize', updatePopoverMaxHeight);
  }, [mentionMenuOpen, height, measuredHeight]);

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || !(runtimeReady || canQueue)) return;
    onSend(trimmed);
    setText('');
    setCaret(0);
  };

  const insertMention = (item: AtMatch) => {
    if (!mentionQuery) return;
    const result = applyMention(text, mentionQuery.start, caret, item.insert, item.cmd);
    const nextQuery = findMentionQuery(result.text, result.caret);
    const nextQueryKey = nextQuery ? `${nextQuery.start}:${nextQuery.query}` : null;
    suppressedQueryResetRef.current = nextQueryKey;
    setDismissedMentionKey(nextQueryKey);
    setText(result.text);
    setCaret(result.caret);
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(result.caret, result.caret);
      setCaret(result.caret);
    });
  };

  const trackCaret = (event: React.SyntheticEvent<HTMLTextAreaElement>) => {
    setCaret(event.currentTarget.selectionStart);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionMenuOpen && mentionQuery && visibleAtMatches.length > 0) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveMentionIndex(
          cycleIndex(visibleAtMatches.length, activeMentionIndex, e.key === 'ArrowDown' ? 1 : -1),
        );
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDismissedMentionKey(mentionQueryKey);
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
        e.preventDefault();
        const item = visibleAtMatches[activeMentionIndex] ?? visibleAtMatches[0];
        if (item) insertMention(item);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
      return;
    }
    if (e.key === 'Tab' && !text && suggestion) {
      e.preventDefault();
      setText(suggestion);
      setCaret(suggestion.length);
      return;
    }
  };

  const tokenMeter = useMemo(() => {
    if (!usage || usage.calls === 0) return null;
    const total = usage.inputTokens + usage.outputTokens;
    const fmt = total >= 1000 ? `${(total / 1000).toFixed(1)}k tok` : `${total} tok`;
    return usage.costKnown ? `${fmt} · $${usage.costUsd.toFixed(4)}` : fmt;
  }, [usage]);
  const modelButtonTitle =
    tokenMeter && !showTokenMeter
      ? `Select AI model or connect a provider. Token usage: ${tokenMeter}`
      : 'Select AI model or connect a provider';
  const reviewControl =
    mode === 'agent' ? (
      <select
        className="fw-select fw-composer-review-select"
        aria-label="Plan review policy"
        value={reviewMode}
        onChange={(e) => onReviewModeChange(e.target.value as ReviewMode)}
      >
        <option value="review">{isNarrow ? 'Review' : 'Review edits'}</option>
        <option value="auto-edits">{isNarrow ? 'Auto edits' : 'Auto-accept edits'}</option>
        <option value="full-auto">Full auto</option>
      </select>
    ) : null;
  const thinkingControl = selectedModel?.thinking ? (
    <div className="fw-thinking-controls">
      <button
        type="button"
        className={`fw-btn fw-btn-sm ${thinkingEnabled ? 'fw-badge-info' : ''}`}
        title="Toggle reasoning / extended thinking"
        aria-label="Thinking"
        aria-pressed={thinkingEnabled}
        onClick={() => onUpdateReasoning(!thinkingEnabled, thinkingEffort)}
      >
        <BrainIcon size={11} />
        <span className="fw-thinking-label">{isNarrow ? '' : 'Think'}</span>
      </button>
      {thinkingEnabled && selectedModel.effortLevels.length > 0 && (
        <select
          className="fw-select fw-composer-effort-select"
          aria-label="Thinking effort"
          value={thinkingEffort}
          onChange={(e) => onUpdateReasoning(true, e.target.value)}
        >
          {selectedModel.effortLevels.map((lvl) => (
            <option key={lvl} value={lvl}>
              {lvl}
            </option>
          ))}
        </select>
      )}
    </div>
  ) : null;
  return (
    <div className={`fw-composer-wrap${isNarrow ? ' is-narrow' : ''}`} ref={composerWrapRef}>
      <div className="fw-composer" ref={composerRef}>
        <div
          className={`fw-composer-resize ${isResizing ? 'is-dragging' : ''}`}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize message box"
          aria-valuemin={COMPOSER_MIN_HEIGHT}
          aria-valuemax={composerMaxHeight(window.innerHeight)}
          aria-valuenow={dragHeight ?? height ?? measuredHeight}
          tabIndex={0}
          title="Drag to resize. Double-click to reset."
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={finishResize}
          onPointerCancel={finishResize}
          onKeyDown={handleResizeKeyDown}
          onDoubleClick={resetHeight}
        />
        {mentionMenuOpen && (
          <div
            id="fw-at-popover"
            className={`fw-at-popover fw-at-popover-size-${atPopoverHeight}`}
            role="listbox"
            aria-label="Slash and @ commands"
          >
            {visibleAtMatches.map((item, index) => (
              <button
                key={item.cmd}
                id={mentionOptionId(item.cmd)}
                type="button"
                className={`fw-at-item ${index === activeMentionIndex ? 'is-active' : ''}`}
                role="option"
                aria-selected={index === activeMentionIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertMention(item)}
              >
                <span className="fw-at-cmd">{item.cmd.trim()}</span>
                <span className="fw-at-desc">{item.desc}</span>
              </button>
            ))}
  </div>
        )}

        {attachments.length > 0 && (
          <div className="fw-attachments-row">
            {attachments.map((att) => (
              <span key={att.id} className="fw-badge">
                <span>{att.fileName}</span>
                <button
                  type="button"
                  className="fw-icon-btn fw-attachment-remove-btn"
                  aria-label={`Remove ${att.fileName}`}
                  onClick={() => onRemoveAttachment(att.id)}
                >
                  <CloseIcon size={10} />
                </button>
              </span>
            ))}
          </div>
        )}

        {queuedMessage && (
          <div className="fw-queued-message">
            <span className="fw-small fw-muted">{runtimeReady ? 'Sends after this reply' : 'Sends when ready'}</span>
            <span className="fw-queued-message-text" title={queuedMessage.text}>{queuedMessage.text}</span>
            <button type="button" className="fw-btn fw-btn-ghost fw-btn-sm" onClick={onEditQueued}>
              Edit
            </button>
            <button
              type="button"
              className="fw-icon-btn"
              aria-label="Remove queued message"
              onClick={onRemoveQueued}
            >
              <CloseIcon size={12} />
            </button>
          </div>
        )}

        <div className="fw-textarea-wrap">
          <textarea
            ref={textareaRef}
            className="fw-textarea"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setCaret(e.target.selectionStart);
            }}
            onSelect={trackCaret}
            onKeyUp={trackCaret}
            onClick={trackCaret}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            aria-label="Message Feather Wand"
            aria-controls={mentionMenuOpen ? 'fw-at-popover' : undefined}
            aria-expanded={mentionMenuOpen}
            aria-activedescendant={
              mentionMenuOpen && activeMention ? mentionOptionId(activeMention.cmd) : undefined
            }
            placeholder={
              !runtimeReady && !canQueue
                ? 'Write a message. You can send it when JMeter is ready.'
                : runtimeReady && suggestion
                  ? ''
                  : 'Ask Feather Wand. Type @ for commands.'
            }
          />
          {!text && runtimeReady && suggestion && (
            <div className="fw-ghost-hint">{suggestion} (Tab)</div>
          )}
        </div>

        <div className="fw-composer-bar">
          <div className="fw-composer-left">
            <div className="fw-segmented" role="group" aria-label="Assistant mode">
              <button
                type="button"
                className={`fw-segmented-btn ${mode === 'chat' ? 'active' : ''}`}
                aria-pressed={mode === 'chat'}
                onClick={() => onModeChange('chat')}
              >
                Chat
              </button>
              <button
                type="button"
                className={`fw-segmented-btn ${mode === 'agent' ? 'active' : ''}`}
                aria-pressed={mode === 'agent'}
                onClick={() => onModeChange('agent')}
              >
                Agent
              </button>
            </div>

            {!isNarrow && reviewControl}

            <button
              type="button"
              className="fw-btn fw-btn-sm fw-model-btn"
              onClick={onOpenModelPicker}
              aria-haspopup="dialog"
              title={modelButtonTitle}
            >
              <ProviderLogo provider={selectedModel?.provider ?? 'free'} />
              <span className="fw-model-btn-label">{selectedModel?.displayName ?? 'Feather Wand Free'}</span>
              <ChevronDownIcon size={11} />
            </button>

            {!isNarrow && thinkingControl}
          </div>

          <div className="fw-composer-right">
            {isNarrow && reviewControl}
            {isNarrow && thinkingControl}
            {showTokenMeter && tokenMeter && (
              <span className="fw-small fw-muted fw-tabular">{tokenMeter}</span>
            )}

            <button
              type="button"
              className="fw-icon-btn fw-composer-attach-btn"
              title="Attach HAR, OpenAPI, JTL, CSV, or Groovy file"
              aria-label="Attach file"
              disabled={!runtimeReady}
              onClick={onPickAttachment}
            >
              <PaperclipIcon size={14} />
            </button>

            {busy ? (
              <>
                {text.trim() && (
                  <button
                    type="button"
                    className="fw-btn fw-btn-sm"
                    onClick={submit}
                    title="Send after this reply"
                    aria-label="Queue message"
                  >
                    {isNarrow ? <SendIcon size={11} /> : 'Queue'}
                  </button>
                )}
                <button
                  type="button"
                  className="fw-btn fw-btn-danger fw-btn-sm"
                  onClick={onStop}
                  title="Stop generation"
                  aria-label="Stop"
                >
                  <StopIcon size={11} />
                  {!isNarrow && <span>Stop</span>}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="fw-btn fw-btn-primary fw-btn-sm"
                aria-label={isNarrow ? 'Send message' : undefined}
                disabled={!(runtimeReady || canQueue) || !text.trim()}
                onClick={submit}
                title="Send message"
              >
                <SendIcon size={11} />
                {!isNarrow && <span>Send</span>}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
