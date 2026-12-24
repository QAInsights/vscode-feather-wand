import React, { useEffect, useRef, useState } from 'react';
import {
  CodeIcon,
  CopyIcon,
  DollarIcon,
  DownloadIcon,
  FeatherWandIcon,
  LinkIcon,
  MoreIcon,
  PeekIcon,
  PlayIcon,
  PlugIcon,
  PlusIcon,
  RecordIcon,
  ShieldCheckIcon,
  SidebarIcon,
  SlidersIcon,
  WrenchIcon,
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
  onOpenProviders: () => void;
  onOpenConnectors: () => void;
  onOpenSettings: () => void;
  onOpenQuickReplies: () => void;
  onOpenPrompts: () => void;
  onOpenRuntime: () => void;
  onOpenWorkload: () => void;
  onOpenCorrelation: () => void;
  onOpenSpend: () => void;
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
  onOpenProviders,
  onOpenConnectors,
  onOpenSettings,
  onOpenQuickReplies,
  onOpenPrompts,
  onOpenRuntime,
  onOpenWorkload,
  onOpenCorrelation,
  onOpenSpend,
  onExportCurrentChat,
  onRunPreflight,
  onCopyMcpConfig,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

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
          {version && <span className="fw-version-pill">v{version}</span>}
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
        <div className="fw-header-tools" role="toolbar" aria-label="Feather Wand tools">
          <button
            type="button"
            className={`fw-btn fw-btn-sm ${recordingActive ? 'fw-badge-error' : 'fw-btn-ghost'}`}
            disabled={!runtimeReady}
            onClick={onOpenRecord}
            title={recordingActive ? `Recording active (${recordingSamples} captured)` : 'Record HTTP traffic (Manual Proxy or AI Browser)'}
          >
            <RecordIcon size={13} />
            <span className="fw-toolbar-label">
              {recordingActive ? `Recording (${recordingSamples})` : 'Record'}
            </span>
          </button>

          <button
            type="button"
            className="fw-btn fw-btn-ghost fw-btn-sm"
            disabled={!runtimeReady}
            onClick={onOpenWorkload}
            title="Workload Designer"
          >
            <SlidersIcon size={13} />
            <span className="fw-toolbar-label">Workload</span>
          </button>

          <button
            type="button"
            className="fw-btn fw-btn-ghost fw-btn-sm"
            disabled={!runtimeReady}
            onClick={onOpenCorrelation}
            title="Correlation Finder"
          >
            <LinkIcon size={13} />
            <span className="fw-toolbar-label">Correlate</span>
          </button>

          <button
            type="button"
            className="fw-btn fw-btn-ghost fw-btn-sm"
            disabled={!runtimeReady}
            onClick={onRunPreflight}
            title="Run preflight check"
          >
            <ShieldCheckIcon size={13} />
            <span className="fw-toolbar-label">Preflight</span>
          </button>

          <button
            type="button"
            className="fw-btn fw-btn-ghost fw-btn-sm"
            disabled={!runtimeReady}
            onClick={onOpenSpend}
            title="Spend limits & usage"
          >
            <DollarIcon size={13} />
            <span className="fw-toolbar-label">Spend</span>
          </button>

          <button
            type="button"
            className="fw-btn fw-btn-ghost fw-btn-sm"
            onClick={onOpenProviders}
            title="Connect AI providers & API keys"
          >
            <PlugIcon size={13} />
            <span className="fw-toolbar-label">Providers</span>
          </button>

          <button
            type="button"
            className="fw-btn fw-btn-ghost fw-btn-sm"
            disabled={!runtimeReady}
            onClick={onOpenConnectors}
            title="External MCP Connectors (Grafana, GitHub, Slack, Jira, Custom)"
          >
            <LinkIcon size={13} />
            <span className="fw-toolbar-label">Connectors</span>
          </button>
        </div>

        <span className="fw-header-divider" aria-hidden="true" />

        <div className="fw-segmented" role="group" aria-label="Editor mode">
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
          className="fw-btn"
          disabled={!runtimeReady || smokeRunning}
          onClick={onRunSmoke}
          title="Run 1-user headless smoke test"
        >
          <PlayIcon size={11} />
          <span>{smokeRunning ? 'Running...' : 'Run smoke'}</span>
        </button>

        <button
          type="button"
          className={`fw-icon-btn ${peekOpen ? 'active' : ''}`}
          title="Toggle Test plan Peek panel"
          aria-label="Toggle Test plan Peek panel"
          onClick={onTogglePeek}
        >
          <PeekIcon size={15} />
        </button>

        <div className="fw-menu-wrap" ref={menuRef}>
          <button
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
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProviders();
                }}
              >
                <PlugIcon size={13} />
                <span>Connect a provider...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenConnectors();
                }}
              >
                <LinkIcon size={13} />
                <span>Connectors (MCP)...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings();
                }}
              >
                <WrenchIcon size={13} />
                <span>Settings...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenQuickReplies();
                }}
              >
                <SlidersIcon size={13} />
                <span>Quick replies...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenPrompts();
                }}
              >
                <PlusIcon size={13} />
                <span>Prompt library...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRuntime();
                }}
              >
                <WrenchIcon size={13} />
                <span>JMeter Runtime...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSpend();
                }}
              >
                <DollarIcon size={13} />
                <span>Spend limits...</span>
              </button>
              <div className="fw-menu-sep" />
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRecord();
                }}
              >
                <RecordIcon size={13} />
                <span>{recordingActive ? `Recording (${recordingSamples})...` : 'Record Test Plan...'}</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenWorkload();
                }}
              >
                <SlidersIcon size={13} />
                <span>Workload Designer...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenCorrelation();
                }}
              >
                <LinkIcon size={13} />
                <span>Correlation Finder...</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onRunPreflight();
                }}
              >
                <ShieldCheckIcon size={13} />
                <span>Run preflight check</span>
              </button>
              <div className="fw-menu-sep" />
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onExportCurrentChat('md');
                }}
              >
                <DownloadIcon size={13} />
                <span>Export chat (Markdown)</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onExportCurrentChat('html');
                }}
              >
                <DownloadIcon size={13} />
                <span>Export chat (HTML)</span>
              </button>
              <button
                type="button"
                className="fw-menu-item"
                role="menuitem"
                disabled={!runtimeReady}
                onClick={() => {
                  setMenuOpen(false);
                  onCopyMcpConfig();
                }}
              >
                <CopyIcon size={13} />
                <span>Copy MCP config</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
