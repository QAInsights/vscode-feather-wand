import React, { useEffect, useRef, useState } from 'react';
import {
  CodeIcon,
  CopyIcon,
  DownloadIcon,
  FeatherWandIcon,
  GearIcon,
  LinkIcon,
  MoreIcon,
  PeekIcon,
  PlayIcon,
  PlusIcon,
  RecordIcon,
  ShieldCheckIcon,
  SidebarIcon,
  SlidersIcon,
} from './Icons';

interface HeaderBarProps {
  version: string;
  sidebarOpen: boolean;
  peekOpen: boolean;
  smokeRunning: boolean;
  recordingActive: boolean;
  recordingSamples: number;
  runtimeReady: boolean;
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
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);

  const runMenuAction = (action: () => void) => {
    menuTriggerRef.current?.focus();
    setMenuOpen(false);
    action();
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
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
          <span>Feather Wand</span>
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
        <div className="fw-header-tools" role="toolbar" aria-label="Primary actions">
          <button
            type="button"
            className={`fw-btn fw-btn-sm ${recordingActive ? 'fw-badge-danger' : 'fw-btn-ghost'}`}
            disabled={!runtimeReady}
            onClick={onOpenRecord}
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
            title="Run 1-user smoke test"
          >
            <PlayIcon size={11} />
            <span className="fw-toolbar-label">{smokeRunning ? 'Running...' : 'Smoke'}</span>
          </button>
        </div>

        <span className="fw-header-divider" aria-hidden="true" />

        <div className="fw-segmented" role="group" aria-label="Editor view">
          <button type="button" className="fw-segmented-btn active" aria-pressed="true">
            Agent
          </button>
          <button
            type="button"
            className="fw-segmented-btn"
            aria-pressed="false"
            onClick={onOpenXml}
            title="Switch to raw .jmx XML editor"
          >
            <CodeIcon size={12} />
            <span>XML</span>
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

        <div className="fw-menu-wrap" ref={menuRef}>
          <button
            ref={menuTriggerRef}
            type="button"
            className="fw-icon-btn"
            title="More actions"
            aria-label="More actions"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <MoreIcon size={15} />
          </button>

          {menuOpen && (
            <div className="fw-menu" role="menu">
              <div className="fw-menu-section">Tools</div>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady || smokeRunning}
                onClick={() => runMenuAction(onRunSmoke)}
              >
                <PlayIcon size={12} />
                <span>{smokeRunning ? 'Running smoke test...' : 'Run smoke test'}</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(onOpenRecord)}
              >
                <RecordIcon size={13} />
                <span>{recordingActive ? `Recording (${recordingSamples})...` : 'Record test plan...'}</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(onOpenWorkload)}
              >
                <SlidersIcon size={13} />
                <span>Workload designer...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(onOpenCorrelation)}
              >
                <LinkIcon size={13} />
                <span>Correlation finder...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(onRunPreflight)}
              >
                <ShieldCheckIcon size={13} />
                <span>Preflight check</span>
              </button>

              <div className="fw-menu-sep" />
              <div className="fw-menu-section">Export</div>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(() => onExportCurrentChat('md'))}
              >
                <DownloadIcon size={13} />
                <span>Export chat (Markdown)</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(() => onExportCurrentChat('html'))}
              >
                <DownloadIcon size={13} />
                <span>Export chat (HTML)</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => runMenuAction(onCopyMcpConfig)}
              >
                <CopyIcon size={13} />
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
