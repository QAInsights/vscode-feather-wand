import React, { useEffect, useRef, useState } from 'react';
import { useMenuKeyboard } from '../lib/useMenuKeyboard';
import type { DaemonState } from '../../daemon/daemonState';
import type { RuntimeStatus } from '../../daemon/types';
import type { StartupAction } from '../lib/startupView';
import { JMeterStatus } from './JMeterStatus';
import {
  FeatherWandIcon,
  GearIcon,
  MoreIcon,
  PeekIcon,
  PlayIcon,
  PlusIcon,
  RecordIcon,
  SidebarIcon,
} from './Icons';

interface HeaderBarProps {
  version: string;
  sidebarOpen: boolean;
  peekOpen: boolean;
  smokeRunning: boolean;
  recordingActive: boolean;
  recordingSamples: number;
  runtimeReady: boolean;
  daemon: DaemonState | null;
  runtime: RuntimeStatus | null;
  onStartupAction: (action: StartupAction) => void;
  onOpenJMeterSettings: () => void;
  canExportChat: boolean;
  preflightRunning: boolean;
  onToggleSidebar: () => void;
  onTogglePeek: () => void;
  onNewChat: () => void;
  onOpenXml: () => void;
  onRunSmoke: () => void;
  onOpenRecord: () => void;
  onOpenSettings: () => void;
  onOpenWorkload: () => void;
  onOpenCorrelation: () => void;
  onExportCurrentChat: (format: 'md' | 'html') => void;
  onRunPreflight: () => void;
  onCopyMcpConfig: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  version,
  sidebarOpen,
  peekOpen,
  smokeRunning,
  recordingActive,
  recordingSamples,
  runtimeReady,
  daemon,
  runtime,
  onStartupAction,
  onOpenJMeterSettings,
  canExportChat,
  preflightRunning,
  onToggleSidebar,
  onTogglePeek,
  onNewChat,
  onOpenXml,
  onRunSmoke,
  onOpenRecord,
  onOpenSettings,
  onOpenWorkload,
  onOpenCorrelation,
  onExportCurrentChat,
  onRunPreflight,
  onCopyMcpConfig,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const menuKeyboard = useMenuKeyboard(menuOpen, () => setMenuOpen(false));
  const { menuRef, triggerRef } = menuKeyboard;

  const runMenuAction = (action: () => void) => {
    triggerRef.current?.focus();
    setMenuOpen(false);
    action();
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  return (
    <header className="fw-header">
      <div className="fw-header-group">
        <button
          type="button"
          className={`fw-icon-btn ${sidebarOpen ? 'active' : ''}`}
          title="Toggle Chats sidebar"
          aria-label="Toggle Chats sidebar"
          onClick={onToggleSidebar}
        >
          <SidebarIcon size={15} />
        </button>

        <div className="fw-brand">
          <span className="fw-brand-mark">
            <FeatherWandIcon size={14} />
          </span>
          <span className="fw-brand-name">Feather Wand</span>
        </div>

        <button
          type="button"
          className="fw-icon-btn"
          title="New chat"
          aria-label="New chat"
          onClick={onNewChat}
        >
          <PlusIcon size={15} />
        </button>
      </div>

      <div className="fw-header-group">
        {daemon && (
          <JMeterStatus
            daemon={daemon}
            runtime={runtime}
            version={version}
            onAction={onStartupAction}
            onOpenSettings={onOpenJMeterSettings}
          />
        )}
        <div className="fw-header-tools" role="toolbar" aria-label="Primary actions">
          <button
            type="button"
            className={`fw-btn fw-btn-sm ${recordingActive ? 'fw-badge-danger' : 'fw-btn-ghost'}`}
            disabled={!runtimeReady}
            onClick={onOpenRecord}
            aria-label="Record HTTP traffic"
            title={recordingActive ? `Recording active (${recordingSamples} captured)` : 'Record HTTP traffic'}
          >
            <RecordIcon size={13} />
            <span className="fw-toolbar-label">
              {recordingActive ? `Recording (${recordingSamples})` : 'Record'}
            </span>
          </button>

          <button
            type="button"
            className="fw-btn fw-btn-ghost fw-btn-sm"
            disabled={!runtimeReady || smokeRunning}
            onClick={onRunSmoke}
            aria-label="Run 1-user smoke test"
            title="Run 1-user smoke test"
          >
            <PlayIcon size={11} />
            <span className="fw-toolbar-label">{smokeRunning ? 'Running…' : 'Smoke'}</span>
          </button>
        </div>

        <button
          type="button"
          className={`fw-icon-btn ${peekOpen ? 'active' : ''}`}
          title="Toggle Test Plan panel"
          aria-label="Toggle Test Plan panel"
          onClick={onTogglePeek}
        >
          <PeekIcon size={15} />
        </button>

        <button
          type="button"
          className="fw-icon-btn"
          title="Settings"
          aria-label="Settings"
          onClick={onOpenSettings}
        >
          <GearIcon size={16} />
        </button>

        <div className="fw-menu-wrap" ref={menuWrapRef}>
          <button
            ref={triggerRef}
            type="button"
            className="fw-icon-btn"
            title="More actions"
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            onKeyDown={(event) => menuKeyboard.onTriggerKeyDown(event, () => setMenuOpen(true))}
          >
            <MoreIcon size={15} />
          </button>

          {menuOpen && (
            <div
              ref={menuRef}
              className="fw-menu fw-header-menu"
              role="menu"
              onKeyDown={menuKeyboard.onMenuKeyDown}
            >
              <div className="fw-menu-section">Tools</div>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(onOpenWorkload)}
              >
                <span>Workload designer…</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(onOpenCorrelation)}
              >
                <span>Correlation finder…</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady || preflightRunning}
                onClick={() => runMenuAction(onRunPreflight)}
              >
                <span>{preflightRunning ? 'Checking…' : 'Preflight check'}</span>
              </button>

              <div className="fw-menu-sep" />
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => runMenuAction(onOpenXml)}
              >
                <span>Open as XML</span>
              </button>

              <div className="fw-menu-sep" />
              <div className="fw-menu-section">Export</div>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady || !canExportChat}
                title={canExportChat ? undefined : 'Send a message first'}
                onClick={() => runMenuAction(() => onExportCurrentChat('md'))}
              >
                <span>Export chat as Markdown</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady || !canExportChat}
                title={canExportChat ? undefined : 'Send a message first'}
                onClick={() => runMenuAction(() => onExportCurrentChat('html'))}
              >
                <span>Export chat as HTML</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(onCopyMcpConfig)}
              >
                <span>Copy MCP config</span>
              </button>

              {version && (
                <>
                  <div className="fw-menu-sep" />
                  <div className="fw-menu-footer">Feather Wand v{version}</div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
