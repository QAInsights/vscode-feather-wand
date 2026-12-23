import React, { useEffect, useState } from 'react';
import type { CorrelationCandidateItem } from '../../daemon/types';
import { CloseIcon, LinkIcon, RefreshIcon } from './Icons';

interface CorrelationModalProps {
  candidates: CorrelationCandidateItem[];
  scanning: boolean;
  appliedCount: number | null;
  onScan: () => void;
  onApply: (indices: number[]) => void;
  onClose: () => void;
}

export const CorrelationModal: React.FC<CorrelationModalProps> = ({
  candidates,
  scanning,
  appliedCount,
  onScan,
  onApply,
  onClose,
}) => {
  const [selected, setSelected] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    setSelected(new Set(candidates.map((c) => c.index)));
  }, [candidates]);

  const toggle = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className="fw-modal-backdrop" role="dialog" aria-modal="true" aria-label="Correlation Finder" onClick={onClose}>
      <div className="fw-modal" style={{ width: 'min(660px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            <LinkIcon size={15} />
            <span>Correlation Finder</span>
          </div>
          <div className="fw-header-group">
            <button type="button" className="fw-btn fw-btn-sm" disabled={scanning} onClick={onScan}>
              <RefreshIcon size={12} />
              <span>{scanning ? 'Scanning...' : 'Scan plan'}</span>
            </button>
            <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
              <CloseIcon size={14} />
            </button>
          </div>
        </div>

        <div className="fw-modal-body">
          {appliedCount !== null && (
            <div className="fw-banner fw-banner-info" style={{ borderRadius: 'var(--fw-radius-sm)' }}>
              <span>Applied {appliedCount} correlation extractor(s) to the active test plan.</span>
            </div>
          )}

          {scanning ? (
            <div className="fw-empty">Replaying test plan headlessly and detecting dynamic tokens...</div>
          ) : candidates.length === 0 ? (
            <div className="fw-empty">
              {appliedCount !== null
                ? 'Extractors applied. Click Scan plan to rescan the updated test plan.'
                : <>No dynamic correlation candidates detected yet. Click <strong>Scan plan</strong> to replay and detect dynamic values.</>}
            </div>
          ) : (
            candidates.map((c) => (
              <div key={c.index} className="fw-review-node">
                <label className="fw-review-node-head" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={selected.has(c.index)}
                    onChange={() => toggle(c.index)}
                  />
                  <span className="fw-badge fw-badge-info fw-tabular">{c.extractorType}</span>
                  <strong>${`{${c.variableName || c.parameterName}}`}</strong>
                  <span className="fw-small fw-muted">from {c.sourceSamplerName}</span>
                  <span className="fw-badge fw-tabular" style={{ marginLeft: 'auto' }}>
                    {c.usageCount} target{c.usageCount === 1 ? '' : 's'}
                  </span>
                </label>
                {c.extractionPattern && (
                  <div className="fw-small fw-muted fw-tabular" style={{ paddingLeft: '22px' }}>
                    Pattern: {c.extractionPattern}
                  </div>
                )}
                {c.targetSamplerNames.length > 0 && (
                  <div className="fw-small fw-muted" style={{ paddingLeft: '22px' }}>
                    Used in: {c.targetSamplerNames.join(', ')}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="fw-modal-footer">
          <span className="fw-small fw-muted">Inserts JMeter extractors and replaces hardcoded values automatically.</span>
          <div className="fw-header-group">
            <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="fw-btn fw-btn-primary"
              disabled={selected.size === 0 || scanning}
              onClick={() => onApply(Array.from(selected))}
            >
              Apply selected ({selected.size})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
