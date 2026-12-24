import React, { useEffect, useRef, useState } from 'react';
import type { CorrelationCandidateItem } from '../../daemon/types';
import { LinkIcon, RefreshIcon } from './Icons';
import { Modal } from './Modal';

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
  const selectAllRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelected(new Set(candidates.map((candidate) => candidate.index)));
  }, [candidates]);

  const allSelected =
    candidates.length > 0 && candidates.every((candidate) => selected.has(candidate.index));
  const someSelected = candidates.some((candidate) => selected.has(candidate.index));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allSelected;
    }
  }, [allSelected, someSelected]);

  const toggle = (index: number) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(
      allSelected ? new Set() : new Set(candidates.map((candidate) => candidate.index)),
    );
  };

  const candidateRows = (
    <div className="fw-corr-list">
      {candidates.map((candidate) => (
        <div key={candidate.index} className="fw-corr-row">
          <div className="fw-corr-row-main">
            <label className="fw-corr-row-select">
              <input
                type="checkbox"
                checked={selected.has(candidate.index)}
                onChange={() => toggle(candidate.index)}
              />
              <span className="fw-corr-name fw-mono">
                {'${' + (candidate.variableName || candidate.parameterName) + '}'}
              </span>
              <span className="fw-corr-source">from {candidate.sourceSamplerName}</span>
            </label>
            <span className="fw-corr-usage">
              {candidate.extractorType} · used in {candidate.usageCount}{' '}
              {candidate.usageCount === 1 ? 'request' : 'requests'}
            </span>
          </div>
          {candidate.extractionPattern && (
            <div className="fw-corr-detail fw-corr-pattern">{candidate.extractionPattern}</div>
          )}
          {candidate.targetSamplerNames.length > 0 && (
            <div className="fw-corr-detail fw-corr-used">
              Used in: {candidate.targetSamplerNames.join(', ')}
            </div>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <Modal
      title="Correlation finder"
      icon={<LinkIcon size={15} />}
      onClose={onClose}
      size="lg"
      headerActions={
        <button type="button" className="fw-btn fw-btn-sm" disabled={scanning} onClick={onScan}>
          <RefreshIcon size={12} />
          <span>{scanning ? 'Scanning…' : 'Scan again'}</span>
        </button>
      }
      footer={
        <>
          <span className="fw-small fw-muted">
            Adds an extractor for each selected value and replaces its hard-coded copies.
          </span>
          <div className="fw-header-group">
            <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="fw-btn fw-btn-primary"
              disabled={selected.size === 0 || scanning || appliedCount !== null}
              onClick={() => onApply(Array.from(selected))}
            >
              Correlate {selected.size} {selected.size === 1 ? 'value' : 'values'}
            </button>
          </div>
        </>
      }
    >
      {scanning ? (
        <div className="fw-empty">
          Running the test plan to find values that change between runs…
        </div>
      ) : appliedCount !== null ? (
        <>
          <div className="fw-banner fw-banner-success">
            <span>
              Added {appliedCount} extractor{appliedCount === 1 ? '' : 's'} to the test plan.
            </span>
          </div>
          {candidates.length === 0 ? (
            <div className="fw-empty fw-corr-empty">
              <span>Scan again to check the updated plan.</span>
              <button type="button" className="fw-btn" onClick={onScan}>
                Scan again
              </button>
            </div>
          ) : (
            candidateRows
          )}
        </>
      ) : candidates.length === 0 ? (
        <div className="fw-empty fw-corr-empty">
          <span>No values to correlate were found.</span>
          <button type="button" className="fw-btn" onClick={onScan}>
            Scan again
          </button>
        </div>
      ) : (
        <>
          {candidates.length >= 2 && (
            <label className="fw-corr-select-all">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
              />
              <span>Select all</span>
            </label>
          )}
          {candidateRows}
        </>
      )}
    </Modal>
  );
};
