import React, { useEffect, useRef, useState } from 'react';
import { jmeterVersion, pluginVersion, type DaemonState } from '../../daemon/daemonState';
import type { RuntimeStatus } from '../../daemon/types';
import { daemonIndicator, type StartupAction } from '../lib/startupView';

interface JMeterStatusProps {
  daemon: DaemonState;
  runtime: RuntimeStatus | null;
  version: string;
  onAction: (action: StartupAction) => void;
  onOpenSettings: () => void;
}

export const JMeterStatus: React.FC<JMeterStatusProps> = ({ daemon, runtime, version, onAction, onOpenSettings }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const { kind, label, title } = daemonIndicator(daemon);
  const isSetupFailure = Boolean(daemon.failure?.setupStep);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onMouseDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      buttonRef.current?.focus();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', close);
    };
  }, [open]);

  const run = (action: () => void) => {
    setOpen(false);
    buttonRef.current?.focus();
    action();
  };

  return (
    <div className="fw-menu-wrap" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="fw-btn fw-btn-ghost fw-btn-sm fw-jmeter-status"
        data-kind={kind}
        aria-label={`JMeter status: ${title}`}
        aria-expanded={open}
        title={title}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className={kind === 'busy' ? 'fw-spinner' : 'fw-status-dot'} aria-hidden="true" />
        <span>{label}</span>
      </button>
      {open && (
        <div className="fw-menu fw-jmeter-status-popover" role="group" aria-label="JMeter status">
          <strong>{title}</strong>
          {daemon.failure && <span className="fw-small fw-muted">{daemon.failure.summary}</span>}
          <dl>
            <dt>JMeter</dt>
            <dd title={runtime?.jmeterHome ?? undefined}>
              {runtime?.jmeterHome ? jmeterVersion(runtime) || 'Found' : 'Not found'}
            </dd>
            <dt>Plugin</dt>
            <dd title={runtime?.daemonJar ?? undefined}>
              {(kind === 'ok' && version) || (runtime?.daemonJar ? pluginVersion(runtime) || 'Found' : 'Not found')}
            </dd>
            <dt>Java</dt>
            <dd title={runtime?.javaPath ?? undefined}>{runtime?.javaVersion ?? 'Not found'}</dd>
          </dl>
          <div className="fw-startup-actions">
            {kind === 'ok' && (
              <button type="button" className="fw-btn fw-btn-sm" onClick={() => run(() => onAction('restart'))}>
                Restart
              </button>
            )}
            {(daemon.phase === 'failed' || daemon.phase === 'stopped') && (
              <button
                type="button"
                className="fw-btn fw-btn-sm"
                onClick={() => run(() => onAction(isSetupFailure ? 'install' : 'restart'))}
              >
                {daemon.phase === 'stopped' ? 'Restart JMeter' : 'Try again'}
              </button>
            )}
            {daemon.phase === 'needsRuntime' && (
              <button type="button" className="fw-btn fw-btn-sm" onClick={() => run(onOpenSettings)}>
                Set up JMeter
              </button>
            )}
            <button type="button" className="fw-btn fw-btn-ghost fw-btn-sm" onClick={() => run(() => onAction('log'))}>
              View log
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
