import React, { useState } from 'react';
import type { RecordStatus } from '../../daemon/types';
import { recordStateLabel } from '../lib/recordStateLabel';
import { CopyIcon, LinkIcon, PlusIcon, RecordIcon, StopIcon } from './Icons';
import { Modal } from './Modal';

interface RecordModalProps {
  status: RecordStatus | null;
  selectedModelId: string;
  canCorrelateRecorded?: boolean;
  onStart: (payload: {
    mode: 'manual' | 'ai';
    baseUri?: string;
    port?: number;
    restrictToBaseHost?: boolean;
    includePatterns?: string[];
    prompt?: string;
    model?: string;
    browser?: string;
  }) => void;
  onBeginStep: (name: string) => void;
  onStop: () => void;
  onCopy: (text: string) => void;
  onOpenCorrelation: () => void;
  onClose: () => void;
}

export const RecordModal: React.FC<RecordModalProps> = ({
  status,
  selectedModelId,
  canCorrelateRecorded = true,
  onStart,
  onBeginStep,
  onStop,
  onCopy,
  onOpenCorrelation,
  onClose,
}) => {
  const [mode, setMode] = useState<'manual' | 'ai'>(
    status?.mode === 'ai' ? 'ai' : 'manual',
  );
  const [baseUri, setBaseUri] = useState(status?.baseUri || 'https://');
  const [port, setPort] = useState('8888');
  const [restrictToHost, setRestrictToHost] = useState(false);
  const [includeRegex, setIncludeRegex] = useState('');
  const [prompt, setPrompt] = useState('');
  const [stepName, setStepName] = useState('');

  const isActive = Boolean(status?.active);
  const effectiveMode = isActive ? (status?.mode === 'ai' ? 'ai' : 'manual') : mode;
  const hasCustomIncludes = includeRegex.trim().length > 0;
  const sampleCount = status?.sampleCount ?? 0;

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'ai') {
      onStart({
        mode: 'ai',
        baseUri: baseUri.trim(),
        prompt: prompt.trim(),
        model: selectedModelId,
        browser: 'chromium',
      });
    } else {
      const parsedPort = Number.parseInt(port.trim(), 10);
      const includes = includeRegex
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      onStart({
        mode: 'manual',
        baseUri: baseUri.trim() === 'https://' ? '' : baseUri.trim(),
        port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 0,
        restrictToBaseHost: includes.length === 0 ? restrictToHost : false,
        includePatterns: includes,
      });
    }
  };

  const handleAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepName.trim()) return;
    onBeginStep(stepName.trim());
    setStepName('');
  };

  return (
    <Modal
      title={
        <>
          Record test plan
          {isActive && (
            <span className="fw-badge fw-badge-danger">
              Recording · {sampleCount} {sampleCount === 1 ? 'request' : 'requests'}
            </span>
          )}
        </>
      }
      icon={<RecordIcon size={15} />}
      onClose={onClose}
      size="lg"
      bodyClassName="fw-record-modal-body"
    >
      {!isActive && (
        <div className="fw-segmented" role="tablist" aria-label="Recording mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'manual'}
            className={`fw-segmented-btn fw-record-mode-btn ${mode === 'manual' ? 'active' : ''}`}
            onClick={() => setMode('manual')}
          >
            Proxy
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'ai'}
            className={`fw-segmented-btn fw-record-mode-btn ${mode === 'ai' ? 'active' : ''}`}
            onClick={() => setMode('ai')}
          >
            AI browser
          </button>
        </div>
      )}

      {status?.error && (
        <div className="fw-banner fw-banner-error fw-record-error">
          <span>{status.error}</span>
        </div>
      )}

      {!isActive ? (
        <form onSubmit={handleStart} className="fw-record-form">
          <label className="fw-field">
            <span className="fw-small">
              Website address <span className="fw-muted">({mode === 'ai' ? 'required' : 'optional'})</span>
            </span>
            <input
              type="text"
              className="fw-input"
              value={baseUri}
              onChange={(e) => setBaseUri(e.target.value)}
              placeholder="https://example.com"
              required={mode === 'ai'}
            />
          </label>

          {mode === 'manual' ? (
            <>
              <div className="fw-record-manual-options">
                <label className="fw-field">
                  <span className="fw-small">Proxy port</span>
                  <input
                    type="number"
                    min={0}
                    max={65535}
                    className="fw-input"
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                  />
                  <span className="fw-small fw-muted">Use 0 to pick a free port.</span>
                </label>
                <label
                  className={`fw-field fw-record-host-filter${hasCustomIncludes ? ' is-disabled' : ''}`}
                  title={hasCustomIncludes ? 'Address patterns below take priority' : undefined}
                >
                  <input
                    type="checkbox"
                    checked={!hasCustomIncludes && restrictToHost}
                    disabled={hasCustomIncludes}
                    onChange={(e) => setRestrictToHost(e.target.checked)}
                  />
                  <span className="fw-small">Only record this website</span>
                </label>
              </div>

              <label className="fw-field">
                <span className="fw-small">Only record matching addresses</span>
                <textarea
                  className="fw-input"
                  rows={3}
                  value={includeRegex}
                  onChange={(e) => setIncludeRegex(e.target.value)}
                  placeholder="api\.example\.com(?::\d+)?/.*"
                />
                <span className="fw-small fw-muted">
                  One pattern per line, as host/path without https://. Takes priority over the option above.
                </span>
              </label>
            </>
          ) : (
            <>
              <label className="fw-field">
                <span className="fw-small">What should the browser do?</span>
                <textarea
                  className="fw-input"
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Sign in, search for headphones, open the first product, and add it to the cart."
                  required
                />
              </label>

              <div className="fw-small fw-muted">Uses the model selected in chat.</div>
            </>
          )}

          <div className="fw-record-footer-row">
            {canCorrelateRecorded && status && !status.active && status.sampleCount > 0 ? (
              <button
                type="button"
                className="fw-btn fw-btn-sm"
                onClick={() => {
                  onClose();
                  onOpenCorrelation();
                }}
              >
                <LinkIcon size={12} />
                <span>
                  Find correlations in {status.sampleCount} recorded {status.sampleCount === 1 ? 'request' : 'requests'}
                </span>
              </button>
            ) : (
              <span />
            )}

            <button type="submit" className="fw-btn fw-btn-primary">
              <RecordIcon size={13} />
              <span>Start recording</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="fw-record-active">
          {effectiveMode === 'manual' && (
            <ol className="fw-record-steps">
              <li>
                <div className="fw-record-step-row">
                  <span>Set your browser or system proxy to</span>
                  <span className="fw-mono">127.0.0.1:{status?.port}</span>
                  <button
                    type="button"
                    className="fw-btn fw-btn-sm"
                    onClick={() => onCopy(`http://127.0.0.1:${status?.port}`)}
                  >
                    <CopyIcon size={12} />
                    <span>Copy</span>
                  </button>
                </div>
              </li>
              {status?.certPath && (
                <li>
                  <div className="fw-record-step-row">
                    <span>For HTTPS sites, trust JMeter&apos;s certificate</span>
                    <button
                      type="button"
                      className="fw-btn fw-btn-sm"
                      onClick={() => onCopy(status.certPath)}
                    >
                      <CopyIcon size={12} />
                      <span>Copy path</span>
                    </button>
                  </div>
                  <div className="fw-record-cert-path" title={status.certPath}>
                    {status.certPath}
                  </div>
                </li>
              )}
              <li>
                <span>Browse the site. Start a named step before each part of the journey.</span>
                <form onSubmit={handleAddStep} className="fw-record-step-form">
                  <input
                    type="text"
                    className="fw-input"
                    value={stepName}
                    onChange={(e) => setStepName(e.target.value)}
                    placeholder="Step name, e.g. Checkout"
                  />
                  <button type="submit" className="fw-btn fw-btn-sm" disabled={!stepName.trim()}>
                    <PlusIcon size={12} />
                    <span>Start step</span>
                  </button>
                </form>
                {status?.stepNames?.length ? (
                  <div className="fw-record-current-step">
                    Current step: {status.stepNames[status.stepNames.length - 1]}
                  </div>
                ) : null}
              </li>
            </ol>
          )}

          <div className="fw-record-log" role="region" aria-label="Recording activity" tabIndex={0}>
            <div className="fw-record-log-heading">Activity</div>
            <div className="fw-record-log-summary">
              {recordStateLabel(status?.state ?? '')} · {sampleCount}{' '}
              {sampleCount === 1 ? 'request' : 'requests'} captured
            </div>
            {(status?.progress ?? []).map((line, i) => (
              <div key={i} className="fw-record-log-line">
                {line}
              </div>
            ))}
          </div>

          <div className="fw-record-stop-row">
            <button type="button" className="fw-btn fw-btn-primary" onClick={onStop}>
              <StopIcon size={12} />
              <span>Stop recording</span>
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
