import React, { useEffect, useRef, useState } from 'react';
import {
  CodeIcon,
  CopyIcon,
  FeatherWandIcon,
  MoreIcon,
  PeekIcon,
  PlayIcon,
  PlugIcon,
  PlusIcon,
  ShieldCheckIcon,
  SidebarIcon,
  WrenchIcon,
} from './Icons';

interface HeaderBarProps {
  version: string;
  sidebarOpen: boolean;
  peekOpen: boolean;
  smokeRunning: boolean;
  runtimeReady: boolean;
  onToggleSidebar: () => void;
  onTogglePeek: () => void;
  onNewChat: () => void;
  onOpenXml: () => void;
  onRunSmoke: () => void;
  onOpenProviders: () => void;
  onOpenRuntime: () => void;
  onRunPreflight: () => void;
  onCopyMcpConfig: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  version,
  sidebarOpen,
  peekOpen,
  smokeRunning,
  runtimeReady,
  onToggleSidebar,
  onTogglePeek,
  onNewChat,
  onOpenXml,
  onRunSmoke,
  onOpenProviders,
  onOpenRuntime,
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
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRuntime();
                }}
              >
                <WrenchIcon size={13} />
                <span>JMeter Runtime...</span>
              </button>
              <div className="fw-menu-sep" />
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
