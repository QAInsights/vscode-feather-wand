import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { ChevronLeftIcon } from '../Icons';
import { isModalOpen } from '../Modal';
import { SettingsPage } from './SettingsPage';
import { SETTINGS_SECTIONS, shouldEscapeLeaveSettings, type SettingsSection } from './sections';

interface SettingsViewProps {
  section: SettingsSection;
  isNarrow: boolean;
  runtimeReady: boolean;
  onSectionChange: (section: SettingsSection) => void;
  onBack: () => void;
  children: React.ReactNode;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  section,
  isNarrow,
  runtimeReady,
  onSectionChange,
  onBack,
  children,
}) => {
  const navButtonRefs = useRef<Partial<Record<SettingsSection, HTMLButtonElement | null>>>({});
  const currentSection = SETTINGS_SECTIONS.find((entry) => entry.id === section)!;

  useLayoutEffect(() => {
    navButtonRefs.current[section]?.focus();
  }, [section]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        isModalOpen() ||
        !shouldEscapeLeaveSettings(event.target)
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onBack();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onBack]);

  const showRuntimeWarning = currentSection.needsRuntime && !runtimeReady;

  return (
    <div className={`fw-settings-view${isNarrow ? ' is-narrow' : ''}`}>
      <header className="fw-header fw-settings-topbar">
        <button type="button" className="fw-btn fw-btn-ghost fw-btn-sm" onClick={onBack}>
          <ChevronLeftIcon size={14} />
          <span>Back to chat</span>
        </button>
      </header>
      <div className="fw-settings-layout">
        <nav className="fw-settings-nav" aria-label="Settings">
          {SETTINGS_SECTIONS.map((entry) => (
            <button
              key={entry.id}
              ref={(button) => {
                navButtonRefs.current[entry.id] = button;
              }}
              type="button"
              className="fw-settings-nav-button"
              aria-current={entry.id === section ? 'page' : undefined}
              onClick={() => onSectionChange(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </nav>
        <main className="fw-settings-content">
          {showRuntimeWarning ? (
            <SettingsPage title={currentSection.label}>
              <div className="fw-settings-runtime-warning">
                <p>Start JMeter to change these settings.</p>
                <button
                  type="button"
                  className="fw-btn"
                  onClick={() => onSectionChange('jmeter')}
                >
                  Open JMeter settings
                </button>
              </div>
            </SettingsPage>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
};
