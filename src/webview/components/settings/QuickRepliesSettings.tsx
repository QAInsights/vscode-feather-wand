import React, { useEffect, useRef, useState } from 'react';
import type { QuickRepliesResponse } from '../../../daemon/types';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EditIcon,
  PlusIcon,
  TrashIcon,
} from '../Icons';
import { SettingRow } from './SettingRow';
import { SettingsPage } from './SettingsPage';
import { Switch } from './Switch';

interface QuickReplyDraft {
  symbol: string;
  label: string;
  message: string;
}

interface QuickRepliesSettingsProps {
  data: QuickRepliesResponse | null;
  loading?: boolean;
  onSave: (payload: {
    replies: QuickReplyDraft[];
    sendImmediately: boolean;
  }) => void;
}

const MAX_REPLIES = 7;

export const QuickRepliesSettings: React.FC<QuickRepliesSettingsProps> = ({
  data,
  loading = false,
  onSave,
}) => {
  const [items, setItems] = useState<QuickReplyDraft[]>([]);
  const [sendImmediately, setSendImmediately] = useState(true);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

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
    setHydrated(true);
  }, [data, loading, hydrated]);

  const isLoading = loading || !data || !hydrated;

  const updateItem = (index: number, patch: Partial<QuickReplyDraft>) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
    setError('');
  };

  const addItem = () => {
    if (items.length >= MAX_REPLIES) return;
    const next = [...items, { symbol: 'CHECK', label: 'New reply', message: 'Explain this step.' }];
    setItems(next);
    setEditingIdx(next.length - 1);
  };

  const removeItem = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== index));
    setEditingIdx(null);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = items.slice();
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setItems(next);
    setEditingIdx((prev) => {
      if (prev === index) return target;
      if (prev === target) return index;
      return prev;
    });
    const direction = delta < 0 ? 'up' : 'down';
    const fallback = delta < 0 ? 'down' : 'up';
    window.requestAnimationFrame(() => {
      const rows = listRef.current?.querySelectorAll('.fw-quick-reply-row');
      const row = rows?.[target];
      const button =
        row?.querySelector<HTMLButtonElement>(`button[title="Move ${direction}"]:not([disabled])`) ??
        row?.querySelector<HTMLButtonElement>(`button[title="Move ${fallback}"]:not([disabled])`) ??
        row?.querySelector<HTMLButtonElement>('button[title="Edit quick reply"]');
      button?.focus();
    });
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
  };

  return (
    <SettingsPage
      title="Quick replies"
      headerActions={
        !isLoading && items.length < MAX_REPLIES && (
          <button type="button" className="fw-btn fw-btn-sm" onClick={addItem}>
            <PlusIcon size={12} />
            <span>Add reply</span>
          </button>
        )
      }
      footer={
        !isLoading && (
          <button
            type="submit"
            form="settings-quick-replies-form"
            className="fw-btn fw-btn-primary fw-btn-sm"
          >
            Save quick replies
          </button>
        )
      }
    >
      {isLoading ? (
        <div className="fw-small fw-muted">Loading quick replies…</div>
      ) : (
        <form id="settings-quick-replies-form" className="fw-settings-form" onSubmit={handleSave}>
          <SettingRow
            id="setting-quick-replies-send"
            label="Send quick replies straight away"
            description="When off, clicking one puts it in the message box first."
            control={
              <Switch
                checked={sendImmediately}
                labelId="setting-quick-replies-send"
                onChange={setSendImmediately}
              />
            }
          />

          <div className="fw-list" ref={listRef}>
            {items.map((item, idx) => (
              <div key={idx} className="fw-quick-reply-row">
                <div className="fw-list-row">
                  <div className="fw-list-row-text">
                    <strong>{item.label.trim() || '(untitled)'}</strong>
                    <div className="fw-small fw-muted fw-quick-reply-preview">{item.message}</div>
                  </div>
                  <div className="fw-list-row-actions">
                    <button
                      type="button"
                      className="fw-icon-btn"
                      title="Move up"
                      aria-label={`Move ${item.label} up`}
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                    >
                      <ChevronUpIcon size={13} />
                    </button>
                    <button
                      type="button"
                      className="fw-icon-btn"
                      title="Move down"
                      aria-label={`Move ${item.label} down`}
                      disabled={idx >= items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                    >
                      <ChevronDownIcon size={13} />
                    </button>
                    <button
                      type="button"
                      className={`fw-icon-btn${editingIdx === idx ? ' active' : ''}`}
                      title="Edit quick reply"
                      aria-label={`Edit ${item.label}`}
                      aria-expanded={editingIdx === idx}
                      onClick={() => setEditingIdx(editingIdx === idx ? null : idx)}
                    >
                      <EditIcon size={12} />
                    </button>
                    <button
                      type="button"
                      className="fw-icon-btn"
                      title="Remove quick reply"
                      aria-label={`Remove ${item.label}`}
                      disabled={items.length <= 1}
                      onClick={() => removeItem(idx)}
                    >
                      <TrashIcon size={12} />
                    </button>
                  </div>
                </div>

                {editingIdx === idx && (
                  <div className="fw-quick-reply-editor">
                    <label className="fw-field">
                      <span className="fw-small">Label</span>
                      <input
                        type="text"
                        className="fw-input"
                        maxLength={20}
                        value={item.label}
                        onChange={(e) => updateItem(idx, { label: e.target.value })}
                      />
                    </label>
                    <label className="fw-field">
                      <span className="fw-small">Message</span>
                      <textarea
                        className="fw-input"
                        rows={3}
                        maxLength={280}
                        value={item.message}
                        onChange={(e) => updateItem(idx, { message: e.target.value })}
                      />
                      <span className="fw-small fw-muted">Up to 280 characters.</span>
                    </label>
                    <div className="fw-quick-reply-editor-actions">
                      <button
                        type="button"
                        className="fw-btn fw-btn-sm"
                        onClick={() => setEditingIdx(null)}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {error && (
            <div className="fw-banner fw-banner-error fw-settings-banner">
              <span>{error}</span>
            </div>
          )}
        </form>
      )}
    </SettingsPage>
  );
};
