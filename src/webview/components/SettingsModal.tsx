import React, { useMemo, useState } from 'react';
import type { FeatherWandSettings } from '../../daemon/types';
import { CloseIcon, SearchIcon, WrenchIcon } from './Icons';

interface SettingsModalProps {
  settings: FeatherWandSettings | null;
  onUpdate: (patch: Partial<FeatherWandSettings>) => void;
  onClose: () => void;
}

interface SettingRowSpec {
  id: string;
  title: string;
  description: string;
  keywords: string;
  render: () => React.ReactNode;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onUpdate, onClose }) => {
  const [query, setQuery] = useState('');

  const rows: SettingRowSpec[] = useMemo(() => {
    if (!settings) return [];
    return [
      {
        id: 'streamingEnabled',
        title: 'Stream responses',
        description: 'Show tokens as they arrive (disable behind proxies that buffer SSE streams).',
        keywords: 'stream sse tokens live',
        render: () => (
          <input
            type="checkbox"
            checked={settings.streamingEnabled}
            onChange={(e) => onUpdate({ streamingEnabled: e.target.checked })}
          />
        ),
      },
      {
        id: 'defaultReviewMode',
        title: 'Default agent mode',
        description: 'How agent edits to the test plan are applied in new chats.',
        keywords: 'review auto edits full-auto policy',
        render: () => (
          <select
            className="fw-select"
            value={settings.defaultReviewMode}
            onChange={(e) =>
              onUpdate({
                defaultReviewMode: e.target.value as FeatherWandSettings['defaultReviewMode'],
              })
            }
          >
            <option value="review">Review edits</option>
            <option value="auto-edits">Auto-accept edits</option>
            <option value="full-auto">Full auto</option>
          </select>
        ),
      },
      {
        id: 'sessionRestore',
        title: 'Restore last chat on open',
        description: 'Automatically restore your previous chat when opening a test plan.',
        keywords: 'restore session history reopen',
        render: () => (
          <input
            type="checkbox"
            checked={settings.sessionRestore}
            onChange={(e) => onUpdate({ sessionRestore: e.target.checked })}
          />
        ),
      },
      {
        id: 'responseChime',
        title: 'Response chime',
        description: 'Play a subtle chime when a response finishes.',
        keywords: 'sound audio notification chime',
        render: () => (
          <input
            type="checkbox"
            checked={settings.responseChime}
            onChange={(e) => onUpdate({ responseChime: e.target.checked })}
          />
        ),
      },
      {
        id: 'nextStepEnabled',
        title: 'Suggest next message',
        description: 'After a reply, offer a likely next message in the chat input (press Tab to accept).',
        keywords: 'next step tab suggestion ghost autocomplete',
        render: () => (
          <input
            type="checkbox"
            checked={settings.nextStepEnabled}
            onChange={(e) => onUpdate({ nextStepEnabled: e.target.checked })}
          />
        ),
      },
      {
        id: 'reduceMotion',
        title: 'Reduce motion',
        description: 'Replace animations and transitions with static indicators.',
        keywords: 'motion animation accessibility reduced',
        render: () => (
          <input
            type="checkbox"
            checked={settings.reduceMotion}
            onChange={(e) => onUpdate({ reduceMotion: e.target.checked })}
          />
        ),
      },
      {
        id: 'messageDelivery',
        title: 'Message delivery while busy',
        description: 'What happens to a message sent while a response is still streaming.',
        keywords: 'queue steer busy delivery',
        render: () => (
          <select
            className="fw-select"
            value={settings.messageDelivery}
            onChange={(e) =>
              onUpdate({ messageDelivery: e.target.value as 'queue' | 'steer' })
            }
          >
            <option value="queue">Queue after current turn</option>
            <option value="steer">Steer active turn</option>
          </select>
        ),
      },
      {
        id: 'telemetryEnabled',
        title: 'Anonymous usage telemetry (Privacy)',
        description: 'Share anonymous feature counters to help prioritize Feather Wand improvements.',
        keywords: 'privacy telemetry analytics opt-out',
        render: () => (
          <input
            type="checkbox"
            checked={settings.telemetryEnabled}
            onChange={(e) => onUpdate({ telemetryEnabled: e.target.checked })}
          />
        ),
      },
    ];
  }, [settings, onUpdate]);

  const filtered = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return rows;
    return rows.filter((r) => {
      const hay = `${r.title} ${r.description} ${r.keywords}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [rows, query]);

  return (
    <div
      className="fw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Feather Wand Settings"
      onClick={onClose}
    >
      <div
        className="fw-modal"
        style={{ width: 'min(580px, 100%)', maxHeight: '82vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            <WrenchIcon size={15} />
            <span>Settings</span>
            <span className="fw-small fw-muted">Saved to user.properties</span>
          </div>
          <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        <div className="fw-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflow: 'hidden' }}>
          <div className="fw-search-wrap">
            <span className="fw-search-icon">
              <SearchIcon size={12} />
            </span>
            <input
              type="text"
              className="fw-input fw-input-search"
              placeholder="Search settings..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {settings?.warning && (
            <div className="fw-banner fw-banner-warn" style={{ borderRadius: 'var(--fw-radius-sm)' }}>
              <span>{settings.warning}</span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto' }}>
            {!settings ? (
              <div className="fw-small fw-muted">Loading settings...</div>
            ) : filtered.length === 0 ? (
              <div className="fw-small fw-muted">No matching setting.</div>
            ) : (
              filtered.map((row) => (
                <div
                  key={row.id}
                  className="fw-card"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500, fontSize: '13px' }}>{row.title}</div>
                    <div className="fw-small fw-muted">{row.description}</div>
                  </div>
                  <div style={{ flexShrink: 0 }}>{row.render()}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
