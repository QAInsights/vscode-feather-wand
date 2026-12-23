import React, { useState } from 'react';
import type { WorkloadResult } from '../../daemon/types';
import { CheckIcon, CloseIcon, CopyIcon, SlidersIcon } from './Icons';

interface WorkloadDesignerModalProps {
  result: WorkloadResult | null;
  calculating: boolean;
  onCalculate: (query: string) => void;
  onCopy: (text: string) => void;
  onClose: () => void;
}

export function normalizeDurationInput(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return /^\d+(?:\.\d+)?$/.test(trimmed) ? `${trimmed}s` : trimmed;
}

export function formatCliCommandForPlatform(command: string, isWindows: boolean): string {
  if (!isWindows) {
    return command;
  }
  return command
    .replace(/^export\s+HEAP=("[^"]*"|\S+)/m, '$env:HEAP=$1')
    .replace(/ \\\r?\n/g, ' `\n');
}

export const WorkloadDesignerModal: React.FC<WorkloadDesignerModalProps> = ({
  result,
  calculating,
  onCalculate,
  onCopy,
  onClose,
}) => {
  const [users, setUsers] = useState('100');
  const [rps, setRps] = useState('');
  const [ramp, setRamp] = useState('2m');
  const [hold, setHold] = useState('10m');
  const [thinkMs, setThinkMs] = useState('1000');
  const [copied, setCopied] = useState(false);

  const buildQuery = () => {
    const parts: string[] = [];
    if (users.trim()) parts.push(`${users.trim()} users`);
    if (rps.trim()) parts.push(`${rps.trim()} rps`);
    const rampNorm = normalizeDurationInput(ramp);
    const holdNorm = normalizeDurationInput(hold);
    if (rampNorm) parts.push(`ramp ${rampNorm}`);
    if (holdNorm) parts.push(`for ${holdNorm}`);
    if (thinkMs.trim()) parts.push(`think ${thinkMs.trim()}ms`);
    return parts.join(', ');
  };

  const handleCalculate = (e: React.FormEvent) => {
    e.preventDefault();
    onCalculate(buildQuery());
  };

  const rampSec = result?.rampSeconds ?? 120;
  const holdSec = result?.holdSeconds ?? 600;
  const totalSec = Math.max(1, rampSec + holdSec + Math.round(rampSec * 0.3));
  const rampX = Math.round((rampSec / totalSec) * 280) + 20;
  const holdX = Math.round(((rampSec + holdSec) / totalSec) * 280) + 20;

  const isWindows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
  const displayCommand = result?.command ? formatCliCommandForPlatform(result.command, isWindows) : '';

  return (
    <div className="fw-modal-backdrop" role="dialog" aria-modal="true" aria-label="Workload Designer" onClick={onClose}>
      <div className="fw-modal" style={{ width: 'min(620px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            <SlidersIcon size={15} />
            <span>Workload Designer</span>
          </div>
          <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        <form className="fw-modal-body" onSubmit={handleCalculate}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
            <div className="fw-field">
              <label htmlFor="fw-wl-users">Virtual users</label>
              <input id="fw-wl-users" className="fw-input" value={users} onChange={(e) => setUsers(e.target.value)} placeholder="100" />
            </div>
            <div className="fw-field">
              <label htmlFor="fw-wl-rps">Target / cap RPS (optional)</label>
              <input id="fw-wl-rps" className="fw-input" value={rps} onChange={(e) => setRps(e.target.value)} placeholder="e.g. 50" />
            </div>
            <div className="fw-field">
              <label htmlFor="fw-wl-think">Think time (ms)</label>
              <input id="fw-wl-think" className="fw-input" value={thinkMs} onChange={(e) => setThinkMs(e.target.value)} placeholder="1000" />
            </div>
            <div className="fw-field">
              <label htmlFor="fw-wl-ramp">Ramp-up</label>
              <input id="fw-wl-ramp" className="fw-input" value={ramp} onChange={(e) => setRamp(e.target.value)} placeholder="2m" />
            </div>
            <div className="fw-field">
              <label htmlFor="fw-wl-hold">Hold duration</label>
              <input id="fw-wl-hold" className="fw-input" value={hold} onChange={(e) => setHold(e.target.value)} placeholder="10m" />
            </div>
            <div className="fw-field" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="fw-btn fw-btn-primary" disabled={calculating}>
                {calculating ? 'Calculating...' : 'Calculate'}
              </button>
            </div>
          </div>

          {result && (
            <>
              <div className="fw-kpi-grid">
                <div className="fw-kpi">
                  <div className="fw-kpi-label">Threads</div>
                  <div className="fw-kpi-val">{result.threads}</div>
                </div>
                <div className="fw-kpi">
                  <div className="fw-kpi-label">Ramp-up</div>
                  <div className="fw-kpi-val">{result.rampSeconds}s</div>
                </div>
                <div className="fw-kpi">
                  <div className="fw-kpi-label">Hold</div>
                  <div className="fw-kpi-val">{result.holdSeconds}s</div>
                </div>
                <div className="fw-kpi">
                  <div className="fw-kpi-label">Generators</div>
                  <div className="fw-kpi-val">{result.agents}</div>
                </div>
              </div>

              <div className="fw-review-node">
                <div className="fw-small fw-muted" style={{ marginBottom: '4px', fontWeight: 600 }}>
                  Load shape preview
                </div>
                <svg viewBox="0 0 320 90" width="100%" height="90" aria-label="Load shape chart">
                  <line x1="20" y1="74" x2="300" y2="74" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1" />
                  <polygon
                    points={`20,74 ${rampX},18 ${holdX},18 300,74`}
                    fill="var(--fw-link)"
                    fillOpacity="0.18"
                  />
                  <polyline
                    points={`20,74 ${rampX},18 ${holdX},18 300,74`}
                    fill="none"
                    stroke="var(--fw-link)"
                    strokeWidth="2"
                  />
                  <text x="20" y="86" fontSize="9" fill="var(--fw-fg-muted)">0s</text>
                  <text x={rampX} y="13" fontSize="9" textAnchor="middle" fill="var(--fw-fg)">{result.threads} VU</text>
                  <text x="300" y="86" fontSize="9" textAnchor="end" fill="var(--fw-fg-muted)">{totalSec}s</text>
                </svg>
              </div>

              {displayCommand && (
                <div className="fw-code-block" style={{ margin: 0 }}>
                  <div className="fw-code-header">
                    <span>JMeter CLI command{isWindows ? ' (PowerShell)' : ''}</span>
                    <button
                      type="button"
                      className="fw-btn fw-btn-ghost fw-btn-sm"
                      onClick={() => {
                        onCopy(displayCommand);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1500);
                      }}
                    >
                      {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre>
                    <code>{displayCommand}</code>
                  </pre>
                </div>
              )}

              {result.warnings.length > 0 && (
                <div className="fw-banner fw-banner-warn" style={{ borderRadius: 'var(--fw-radius-sm)', flexDirection: 'column', alignItems: 'flex-start', gap: '3px' }}>
                  {result.warnings.map((w) => (
                    <div key={w} className="fw-small">{w}</div>
                  ))}
                </div>
              )}
            </>
          )}
        </form>

        <div className="fw-modal-footer">
          <span className="fw-small fw-muted">Uses the same WorkloadCalculator engine as JMeter.</span>
          <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
