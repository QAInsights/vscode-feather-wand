import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { SessionSummary, SessionsResponse } from '../../daemon/types';
import {
  ArchiveIcon,
  DownloadIcon,
  EditIcon,
  MoreIcon,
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
  const [openMenu, setOpenMenu] = useState<{ item: SessionSummary; top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const runMenuAction = (action: () => void) => {
    triggerRef.current?.focus();
    setOpenMenu(null);
    action();
  };

  useEffect(() => {
    setOpenMenu(null);
  }, [tab]);

  useEffect(() => {
    if (!openMenu) return;
    const firstItem = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    firstItem?.focus();

    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (
        (menuRef.current && target && menuRef.current.contains(target)) ||
        target?.closest('[data-fw-session-menu-trigger]')?.getAttribute('data-fw-session-menu-trigger') ===
          openMenu.item.id
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpenMenu(null);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(currentIdx + 1) % items.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(currentIdx - 1 + items.length) % items.length].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (e.key === 'Tab') {
      setOpenMenu(null);
    }
  };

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

      <div className="fw-session-list" onScroll={() => openMenu && setOpenMenu(null)}>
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
                const isMenuOpen = openMenu?.item.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`fw-session-item ${isActive ? 'active' : ''} ${isMenuOpen ? 'menu-open' : ''}`}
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
                          style={{ height: '22px', fontSize: 'var(--fw-text-sm)' }}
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

                    {!isEditing && (
                      <div
                        className="fw-session-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className={`fw-icon-btn ${isMenuOpen ? 'active' : ''}`}
                          data-fw-session-menu-trigger={item.id}
                          title="Chat actions"
                          aria-label="Chat actions"
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isMenuOpen) {
                              setOpenMenu(null);
                              return;
                            }
                            const rect = e.currentTarget.getBoundingClientRect();
                            const menuWidth = 180;
                            const estimatedHeight = tab === 'trash' ? 76 : 210;
                            const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
                            const top =
                              rect.bottom + estimatedHeight + 8 > window.innerHeight
                                ? Math.max(8, rect.top - estimatedHeight - 4)
                                : rect.bottom + 4;
                            triggerRef.current = e.currentTarget;
                            setOpenMenu({ item, top, left });
                          }}
                        >
                          <MoreIcon size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {openMenu && (
        <div
          ref={menuRef}
          className="fw-menu"
          role="menu"
          style={{
            position: 'fixed',
            top: `${openMenu.top}px`,
            left: `${openMenu.left}px`,
            right: 'auto',
            minWidth: '180px',
            zIndex: 80,
          }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={handleMenuKeyDown}
        >
          {tab === 'trash' ? (
            <>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  const id = openMenu.item.id;
                  runMenuAction(() => onSessionAction(id, 'restore'));
                }}
              >
                <RestoreIcon size={12} />
                <span>Restore chat</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  const id = openMenu.item.id;
                  runMenuAction(() => onSessionAction(id, 'deletePermanent'));
                }}
              >
                <TrashIcon size={12} />
                <span>Delete permanently</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  const target = openMenu.item;
                  runMenuAction(() => {
                    setEditingId(target.id);
                    setDraftTitle(target.title || '');
                  });
                }}
              >
                <EditIcon size={12} />
                <span>Rename</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  const target = openMenu.item;
                  runMenuAction(() => onSessionAction(target.id, target.pinned ? 'unpin' : 'pin'));
                }}
              >
                <PinIcon size={12} filled={openMenu.item.pinned} />
                <span>{openMenu.item.pinned ? 'Unpin' : 'Pin'}</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  const target = openMenu.item;
                  runMenuAction(() => onSessionAction(target.id, target.archived ? 'unarchive' : 'archive'));
                }}
              >
                <ArchiveIcon size={12} />
                <span>{openMenu.item.archived ? 'Move to Active' : 'Mark Done'}</span>
              </button>
              <div className="fw-menu-sep" />
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  const id = openMenu.item.id;
                  runMenuAction(() => onExportSession(id, 'md'));
                }}
              >
                <DownloadIcon size={12} />
                <span>Export Markdown</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  const id = openMenu.item.id;
                  runMenuAction(() => onExportSession(id, 'html'));
                }}
              >
                <DownloadIcon size={12} />
                <span>Export HTML</span>
              </button>
              <div className="fw-menu-sep" />
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  const id = openMenu.item.id;
                  runMenuAction(() => onSessionAction(id, 'delete'));
                }}
              >
                <TrashIcon size={12} />
                <span>Move to Trash</span>
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
