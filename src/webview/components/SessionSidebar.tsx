import React, { useMemo, useState } from 'react';
import type { SessionSummary, SessionsResponse } from '../../daemon/types';
import {
  ArchiveIcon,
  DownloadIcon,
  EditIcon,
  PinIcon,
  PlusIcon,
  RestoreIcon,
  SearchIcon,
  TrashIcon,
} from './Icons';

interface SessionSidebarProps {
  sessions: SessionsResponse | null;
  onNewSession: () => void;
  onLoadSession: (id: string) => void;
  onSessionAction: (id: string, action: string, value?: string) => void;
  onExportSession: (id: string, format: 'md' | 'html') => void;
}

type SessionTab = 'active' | 'done' | 'trash';

function formatRelative(ts: number): string {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

export const SessionSidebar: React.FC<SessionSidebarProps> = ({
  sessions,
  onNewSession,
  onLoadSession,
  onSessionAction,
  onExportSession,
}) => {
  const [tab, setTab] = useState<SessionTab>('active');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const commitRename = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onSessionAction(id, 'rename', trimmed);
    }
    setEditingId(null);
  };

  const grouped = useMemo(() => {
    const list: SessionSummary[] =
      tab === 'trash'
        ? (sessions?.trash ?? [])
        : (sessions?.sessions ?? []).filter((s) => (tab === 'done' ? s.archived : !s.archived));

    const q = query.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (s) =>
            (s.title || '').toLowerCase().includes(q) ||
            (s.testPlanName || '').toLowerCase().includes(q),
        )
      : list;

    filtered.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });

    const map = new Map<string, SessionSummary[]>();
    for (const item of filtered) {
      const group = item.pinned
        ? 'Pinned'
        : item.testPlanName && item.testPlanName.trim().length > 0
          ? item.testPlanName
          : 'General';
      const existing = map.get(group);
      if (existing) existing.push(item);
      else map.set(group, [item]);
    }
    return Array.from(map.entries());
  }, [sessions, tab, query]);

  return (
    <aside className="fw-sidebar" aria-label="Chats sidebar">
      <div className="fw-pane-header">
        <span className="fw-pane-title">Chats</span>
        <button
          type="button"
          className="fw-icon-btn"
          title="New chat"
          aria-label="New chat"
          onClick={onNewSession}
        >
          <PlusIcon size={14} />
        </button>
      </div>

      <div className="fw-sidebar-controls">
        <div className="fw-search-wrap">
          <span className="fw-search-icon">
            <SearchIcon size={12} />
          </span>
          <input
            type="text"
            className="fw-input fw-input-search"
            placeholder="Search chats..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search chats"
          />
        </div>

        <div className="fw-segmented" role="tablist" aria-label="Chat filter">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'active'}
            className={`fw-segmented-btn ${tab === 'active' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('active')}
          >
            Active
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'done'}
            className={`fw-segmented-btn ${tab === 'done' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('done')}
          >
            Done
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'trash'}
            className={`fw-segmented-btn ${tab === 'trash' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('trash')}
          >
            Trash
          </button>
        </div>
      </div>

      <div className="fw-session-list">
        {grouped.length === 0 ? (
          <div className="fw-empty">
            {query ? 'No matching chats.' : tab === 'trash' ? 'Trash is empty.' : tab === 'done' ? 'No archived chats.' : 'No chats yet.'}
          </div>
        ) : (
          grouped.map(([group, items]) => (
            <div key={group}>
              <div className="fw-session-group-label">{group}</div>
              {items.map((item) => {
                const isActive = sessions?.activeSessionId === item.id;
                const isEditing = editingId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`fw-session-item ${isActive ? 'active' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (tab !== 'trash' && !isEditing) {
                        onLoadSession(item.id);
                      }
                    }}
                    onDoubleClick={() => {
                      if (tab !== 'trash') {
                        setEditingId(item.id);
                        setDraftTitle(item.title || '');
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if ((e.key === 'Enter' || e.key === ' ') && tab !== 'trash' && !isEditing) {
                        e.preventDefault();
                        onLoadSession(item.id);
                      }
                    }}
                  >
                    <div className="fw-session-meta">
                      {isEditing ? (
                        <input
                          type="text"
                          className="fw-input"
                          style={{ height: '22px', fontSize: '12px' }}
                          value={draftTitle}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onBlur={() => commitRename(item.id)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') commitRename(item.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                        />
                      ) : (
                        <div className="fw-session-title">{item.title || 'Untitled chat'}</div>
                      )}
                      <div className="fw-session-sub">
                        <span className="fw-tabular">{item.turnCount} turns</span>
                        <span>·</span>
                        <span>{formatRelative(item.updatedAt)}</span>
                      </div>
                    </div>

                    <div
                      className="fw-session-actions"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {tab === 'trash' ? (
                        <>
                          <button
                            type="button"
                            className="fw-icon-btn"
                            title="Restore chat"
                            aria-label="Restore chat"
                            onClick={() => onSessionAction(item.id, 'restore')}
                          >
                            <RestoreIcon size={12} />
                          </button>
                          <button
                            type="button"
                            className="fw-icon-btn"
                            title="Delete permanently"
                            aria-label="Delete permanently"
                            onClick={() => onSessionAction(item.id, 'deletePermanent')}
                          >
                            <TrashIcon size={12} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="fw-icon-btn"
                            title="Rename chat"
                            aria-label="Rename chat"
                            onClick={() => {
                              setEditingId(item.id);
                              setDraftTitle(item.title || '');
                            }}
                          >
                            <EditIcon size={11} />
                          </button>
                          <button
                            type="button"
                            className="fw-icon-btn"
                            title="Export Markdown"
                            aria-label="Export Markdown"
                            onClick={() => onExportSession(item.id, 'md')}
                          >
                            <DownloadIcon size={11} />
                          </button>
                          <button
                            type="button"
                            className="fw-icon-btn"
                            title={item.pinned ? 'Unpin chat' : 'Pin chat'}
                            aria-label={item.pinned ? 'Unpin chat' : 'Pin chat'}
                            onClick={() => onSessionAction(item.id, item.pinned ? 'unpin' : 'pin')}
                          >
                            <PinIcon size={12} filled={item.pinned} />
                          </button>
                          <button
                            type="button"
                            className="fw-icon-btn"
                            title={item.archived ? 'Move to Active' : 'Mark Done'}
                            aria-label={item.archived ? 'Move to Active' : 'Mark Done'}
                            onClick={() =>
                              onSessionAction(item.id, item.archived ? 'unarchive' : 'archive')
                            }
                          >
                            <ArchiveIcon size={12} />
                          </button>
                          <button
                            type="button"
                            className="fw-icon-btn"
                            title="Move to Trash"
                            aria-label="Move to Trash"
                            onClick={() => onSessionAction(item.id, 'delete')}
                          >
                            <TrashIcon size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
