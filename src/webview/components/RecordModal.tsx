import React, { useState } from 'react';
import type { RecordStatus } from '../../daemon/types';
import { CloseIcon, CopyIcon, LinkIcon, PlusIcon, RecordIcon, StopIcon } from './Icons';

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
  const [browser, setBrowser] = useState('chromium');
  const [stepName, setStepName] = useState('');

  const isActive = Boolean(status?.active);
  const effectiveMode = isActive ? (status?.mode === 'ai' ? 'ai' : 'manual') : mode;
  const hasCustomIncludes = includeRegex.trim().length > 0;

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'ai') {
      onStart({
        mode: 'ai',
        baseUri: baseUri.trim(),
        prompt: prompt.trim(),
        model: selectedModelId,
        browser,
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
    <div
      className="fw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Record HTTP Traffic"
      onClick={onClose}
    >
      <div
        className="fw-modal"
        style={{ width: 'min(620px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            <RecordIcon size={15} />
            <span>Record Test Plan</span>
            {isActive && (
              <span className="fw-badge fw-badge-error">
                Recording ({status?.sampleCount ?? 0})
              </span>
            )}
          </div>
          <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        <div className="fw-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {!isActive && (
            <div className="fw-segmented" role="tablist" aria-label="Recording mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'manual'}
                className={`fw-segmented-btn ${mode === 'manual' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setMode('manual')}
              >
                Manual Proxy Recorder
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'ai'}
                className={`fw-segmented-btn ${mode === 'ai' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setMode('ai')}
              >
                AI Browser Recording
              </button>
            </div>
          )}

          {status?.error && (
            <div className="fw-banner fw-banner-error" style={{ borderRadius: 'var(--fw-radius-sm)' }}>
              <span>{status.error}</span>
            </div>
          )}

          {!isActive ? (
            <form onSubmit={handleStart} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <label className="fw-field">
                <span className="fw-small fw-muted">
                  Target base URL {mode === 'ai' ? '(required)' : '(optional)'}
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
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <label className="fw-field">
                      <span className="fw-small fw-muted">Proxy port (0 = auto)</span>
                      <input
                        type="number"
                        min={0}
                        max={65535}
                        className="fw-input"
                        value={port}
                        onChange={(e) => setPort(e.target.value)}
                      />
                    </label>
                    <label
                      className="fw-field"
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: '8px',
                        alignSelf: 'end',
                        paddingBottom: '6px',
                        opacity: hasCustomIncludes ? 0.55 : 1,
                      }}
                      title={
                        hasCustomIncludes
                          ? 'Custom include regexes override target-host restriction'
                          : 'Restrict recording to the target base URL host'
                      }
                    >
                      <input
                        type="checkbox"
                        checked={!hasCustomIncludes && restrictToHost}
                        disabled={hasCustomIncludes}
                        onChange={(e) => setRestrictToHost(e.target.checked)}
                      />
                      <span className="fw-small">Only capture target host</span>
                    </label>
                  </div>

                  <label className="fw-field">
                    <span className="fw-small fw-muted">
                      Include regexes — host:port/path, no scheme (optional, overrides target-host filter)
                    </span>
                    <textarea
                      className="fw-input"
                      rows={2}
                      value={includeRegex}
                      onChange={(e) => setIncludeRegex(e.target.value)}
                      placeholder="api\.example\.com(?::\d+)?/.*"
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="fw-field">
                    <span className="fw-small fw-muted">User journey prompt</span>
                    <textarea
                      className="fw-input"
                      rows={3}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Sign in, search for headphones, open the first product, and add it to the cart."
                      required
                    />
                  </label>

                  <label className="fw-field">
                    <span className="fw-small fw-muted">Browser (via Playwright MCP)</span>
                    <select
                      className="fw-select"
                      value={browser}
                      onChange={(e) => setBrowser(e.target.value)}
                    >
                      <option value="chromium">Chromium</option>
                      <option value="firefox">Firefox</option>
                      <option value="webkit">WebKit</option>
                    </select>
                  </label>

                  <div className="fw-small fw-muted">
                    Uses your selected tool-capable model ({selectedModelId}) to drive a real browser through JMeter&apos;s native proxy recorder.
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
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
                    <span>Correlate {status.sampleCount} recorded sampler(s)</span>
                  </button>
                ) : (
                  <span />
                )}

                <button type="submit" className="fw-btn fw-btn-primary">
                  <RecordIcon size={13} />
                  <span>{mode === 'ai' ? 'Start AI Recording' : 'Start Proxy Recorder'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {effectiveMode === 'manual' && (
                <>
                  <div className="fw-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div className="fw-small fw-muted">HTTP(S) Proxy Address</div>
                        <div className="fw-mono">127.0.0.1:{status?.port}</div>
                      </div>
                      <button
                        type="button"
                        className="fw-btn fw-btn-sm"
                        onClick={() => onCopy(`http://127.0.0.1:${status?.port}`)}
                      >
                        <CopyIcon size={12} />
                        <span>Copy proxy</span>
                      </button>
                    </div>

                    {status?.certPath && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <div style={{ minWidth: 0 }}>
                          <div className="fw-small fw-muted">JMeter Root CA (for HTTPS)</div>
                          <div className="fw-mono fw-small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {status.certPath}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="fw-btn fw-btn-sm"
                          onClick={() => onCopy(status.certPath)}
                        >
                          <CopyIcon size={12} />
                          <span>Copy path</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <form onSubmit={handleAddStep} style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      className="fw-input"
                      style={{ flex: 1 }}
                      value={stepName}
                      onChange={(e) => setStepName(e.target.value)}
                      placeholder="New business step name (e.g. 02 Checkout)..."
                    />
                    <button type="submit" className="fw-btn fw-btn-sm" disabled={!stepName.trim()}>
                      <PlusIcon size={12} />
                      <span>Start step</span>
                    </button>
                  </form>
                </>
              )}

              <div className="fw-card" style={{ maxHeight: '180px', overflowY: 'auto' }}>
                <div className="fw-small fw-muted" style={{ marginBottom: '4px' }}>
                  Live status: <strong>{status?.state}</strong> — {status?.sampleCount ?? 0} sampler(s) captured
                </div>
                {(status?.progress ?? []).map((line, i) => (
                  <div key={i} className="fw-small fw-mono" style={{ padding: '1px 0' }}>
                    {line}
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="fw-btn fw-btn-primary" onClick={onStop}>
                  <StopIcon size={12} />
                  <span>Stop Recording</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
