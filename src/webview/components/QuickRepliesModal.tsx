import React, { useEffect, useState } from 'react';
import type { QuickRepliesResponse } from '../../daemon/types';
import { CloseIcon, PlusIcon, TrashIcon } from './Icons';

interface QuickRepliesModalProps {
  data: QuickRepliesResponse | null;
  loading?: boolean;
  onSave: (payload: {
    replies: Array<{ symbol: string; label: string; message: string }>;
    sendImmediately: boolean;
  }) => void;
  onClose: () => void;
}

const SYMBOLS = [
  'CHECK',
  'CROSS',
  'CONTINUE',
  'SEARCH',
  'TEST',
  'CHART',
  'TIMER',
  'ASSERT',
  'USERS',
  'CODE',
];

export const QuickRepliesModal: React.FC<QuickRepliesModalProps> = ({
  data,
  loading = false,
  onSave,
  onClose,
}) => {
  const [items, setItems] = useState<Array<{ symbol: string; label: string; message: string }>>([]);
  const [sendImmediately, setSendImmediately] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [error, setError] = useState('');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (loading || !data || hydrated) return;
    setItems(
      data.replies.map((r) => ({
        symbol: (r.symbol || r.icon || 'CHECK').toUpperCase(),
        label: r.label,
        message: r.message,
      })),
    );
    setSendImmediately(data.sendImmediately);
    setSelectedIdx(0);
    setHydrated(true);
  }, [data, loading, hydrated]);

  const isLoading = loading || !data || !hydrated;
  const current = items[selectedIdx] ?? null;

  const updateCurrent = (patch: Partial<{ symbol: string; label: string; message: string }>) => {
    setItems((prev) => prev.map((it, i) => (i === selectedIdx ? { ...it, ...patch } : it)));
    setError('');
  };

  const addItem = () => {
    if (items.length >= 7) return;
    const next = [...items, { symbol: 'CHECK', label: 'New reply', message: 'Explain this step.' }];
    setItems(next);
    setSelectedIdx(next.length - 1);
  };

  const removeCurrent = () => {
    if (items.length <= 1) return;
    const next = items.filter((_, i) => i !== selectedIdx);
    setItems(next);
    setSelectedIdx(Math.min(selectedIdx, next.length - 1));
  };

  const moveCurrent = (delta: -1 | 1) => {
    const target = selectedIdx + delta;
    if (target < 0 || target >= items.length) return;
    const next = items.slice();
    const [moved] = next.splice(selectedIdx, 1);
    next.splice(target, 0, moved);
    setItems(next);
    setSelectedIdx(target);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    for (const it of items) {
      if (!it.label.trim() || it.label.trim().length > 20) {
        setError('Each label must be 1 to 20 characters.');
        return;
      }
      if (!it.message.trim() || it.message.trim().length > 280) {
        setError('Each message must be 1 to 280 characters.');
        return;
      }
    }
    onSave({ replies: items, sendImmediately });
    onClose();
  };

  return (
    <div
      className="fw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Replies"
      onClick={onClose}
    >
      <div
        className="fw-modal"
        style={{ width: 'min(600px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            <span>Quick Replies</span>
            <span className="fw-small fw-muted">Up to 7 shortcuts below assistant replies</span>
          </div>
          <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        {isLoading ? (
          <div className="fw-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="fw-small fw-muted">Loading quick replies...</div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="fw-btn fw-btn-ghost fw-btn-sm" onClick={onClose}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
        <form className="fw-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} onSubmit={handleSave}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            {items.map((it, idx) => (
              <button
                key={idx}
                type="button"
                className={`fw-chip ${idx === selectedIdx ? 'active' : ''}`}
                style={idx === selectedIdx ? { borderColor: 'var(--fw-accent)' } : undefined}
                onClick={() => setSelectedIdx(idx)}
              >
                {it.label || '(untitled)'}
              </button>
            ))}
            {items.length < 7 && (
              <button type="button" className="fw-btn fw-btn-sm" onClick={addItem}>
                <PlusIcon size={12} />
                <span>Add</span>
              </button>
            )}
          </div>

          {current && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '10px' }}>
                <label className="fw-field">
                  <span className="fw-small fw-muted">Symbol</span>
                  <select
                    className="fw-select"
                    value={current.symbol}
                    onChange={(e) => updateCurrent({ symbol: e.target.value })}
                  >
                    {SYMBOLS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="fw-field">
                  <span className="fw-small fw-muted">Label (max 20 chars)</span>
                  <input
                    type="text"
                    className="fw-input"
                    maxLength={20}
                    value={current.label}
                    onChange={(e) => updateCurrent({ label: e.target.value })}
                  />
                </label>
              </div>

              <label className="fw-field">
                <span className="fw-small fw-muted">Message to send (max 280 chars)</span>
                <textarea
                  className="fw-input"
                  rows={3}
                  maxLength={280}
                  value={current.message}
                  onChange={(e) => updateCurrent({ message: e.target.value })}
                />
              </label>

              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="fw-btn fw-btn-sm"
                  disabled={selectedIdx === 0}
                  onClick={() => moveCurrent(-1)}
                >
                  Move earlier
                </button>
                <button
                  type="button"
                  className="fw-btn fw-btn-sm"
                  disabled={selectedIdx >= items.length - 1}
                  onClick={() => moveCurrent(1)}
                >
                  Move later
                </button>
                <button
                  type="button"
                  className="fw-btn fw-btn-ghost fw-btn-sm"
                  disabled={items.length <= 1}
                  onClick={removeCurrent}
                >
                  <TrashIcon size={12} />
                  <span>Remove</span>
                </button>
              </div>
            </>
          )}

          <label className="fw-field" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
            <input
              type="checkbox"
              checked={sendImmediately}
              onChange={(e) => setSendImmediately(e.target.checked)}
            />
            <span className="fw-small">
              Send immediately on click (uncheck to insert into the chat input instead)
            </span>
          </label>

          {error && (
            <div className="fw-banner fw-banner-error" style={{ borderRadius: 'var(--fw-radius-sm)' }}>
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="fw-btn fw-btn-ghost fw-btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="fw-btn fw-btn-primary fw-btn-sm">
              Save quick replies
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
};
