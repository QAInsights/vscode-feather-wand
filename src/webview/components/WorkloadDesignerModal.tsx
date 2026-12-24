import React, { useState } from 'react';
import type { WorkloadResult } from '../../daemon/types';
import { formatDuration } from '../lib/formatDuration';
import { workloadShape } from '../lib/workloadShape';
import { CheckIcon, CopyIcon, SlidersIcon } from './Icons';
import { Modal } from './Modal';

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
  const shape = workloadShape(rampSec, holdSec);

  const isWindows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
  const displayCommand = result?.command ? formatCliCommandForPlatform(result.command, isWindows) : '';

  return (
    <Modal
      title="Workload designer"
      icon={<SlidersIcon size={15} />}
      onClose={onClose}
      size="lg"
      footer={
        <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
          Close
        </button>
      }
    >
      <form className="fw-modal-form" onSubmit={handleCalculate}>
        <div className="fw-workload-form">
          <div className="fw-field">
            <label htmlFor="fw-wl-users">Virtual users</label>
            <input id="fw-wl-users" className="fw-input" value={users} onChange={(e) => setUsers(e.target.value)} placeholder="100" />
          </div>
          <div className="fw-field">
            <label htmlFor="fw-wl-rps">Requests per second (optional)</label>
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
            <label htmlFor="fw-wl-hold">Hold for</label>
            <input id="fw-wl-hold" className="fw-input" value={hold} onChange={(e) => setHold(e.target.value)} placeholder="10m" />
          </div>
          <div className="fw-workload-submit">
            <button type="submit" className="fw-btn fw-btn-primary" disabled={calculating}>
              {calculating ? 'Calculating…' : 'Calculate'}
            </button>
          </div>
        </div>

        {result && (
          <>
            <div className="fw-kpi-row">
              <div className="fw-kpi-item">
                <div className="fw-kpi-item-label">Threads</div>
                <div className="fw-kpi-item-value">{result.threads}</div>
              </div>
              <div className="fw-kpi-item">
                <div className="fw-kpi-item-label">Ramp-up</div>
                <div className="fw-kpi-item-value">{formatDuration(result.rampSeconds)}</div>
              </div>
              <div className="fw-kpi-item">
                <div className="fw-kpi-item-label">Hold</div>
                <div className="fw-kpi-item-value">{formatDuration(result.holdSeconds)}</div>
              </div>
              <div className="fw-kpi-item">
                <div className="fw-kpi-item-label">Load generators</div>
                <div className="fw-kpi-item-value">{result.agents}</div>
              </div>
            </div>

            <div className="fw-workload-chart">
              <div className="fw-workload-chart-heading">Load shape</div>
              <svg viewBox="0 0 320 90" width="100%" height="90" aria-label="Load shape chart">
                <line x1="20" y1="74" x2="300" y2="74" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1" />
                <polyline
                  points={shape.points}
                  fill="none"
                  stroke="var(--fw-link)"
                  strokeWidth="2"
                />
                <text x="20" y="86" fontSize="9" fill="var(--fw-fg-muted)">{formatDuration(0)}</text>
                <text x={Math.round((rampSec / (shape.totalSec || 1)) * 280) + 20} y="13" fontSize="9" textAnchor="middle" fill="var(--fw-fg)">{result.threads} users</text>
                <text x="300" y="86" fontSize="9" textAnchor="end" fill="var(--fw-fg-muted)">{formatDuration(shape.totalSec)}</text>
              </svg>
            </div>

            {displayCommand && (
              <div className="fw-code-block fw-workload-command">
                <div className="fw-code-header">
                  <span>JMeter command{isWindows ? ' (PowerShell)' : ''}</span>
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
                <pre tabIndex={0} role="region" aria-label="JMeter CLI command preview">
                  <code>{displayCommand}</code>
                </pre>
              </div>
            )}

            {result.warnings.length > 0 && (
              <div className="fw-banner fw-banner-warn fw-banner-stack fw-workload-warnings">
                <ul className="fw-workload-list">
                  {result.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.assumptions.length > 0 && (
              <div className="fw-workload-assumptions">
                <div className="fw-workload-assumptions-heading">Assumptions</div>
                <ul className="fw-workload-list">
                  {result.assumptions.map((assumption) => (
                    <li key={assumption}>{assumption}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </form>
    </Modal>
  );
};
