import React, { useMemo, useRef, useState } from 'react';
import type { ModelInfo, ModelsResponse } from '../../daemon/types';
import { ProviderLogo } from './ProviderLogo';
import {
  BrainIcon,
  EyeIcon,
  PlugIcon,
  RefreshIcon,
  SearchIcon,
  StarIcon,
} from './Icons';
import { Modal } from './Modal';

interface ModelPickerModalProps {
  modelsResponse: ModelsResponse | null;
  selectedModelId: string;
  onSelect: (modelId: string) => void;
  onTogglePin: (modelId: string) => void;
  onRefresh: () => void;
  onOpenProviders: () => void;
  onClose: () => void;
}

const fmtContext = (tokens: number) => {
  if (!tokens) return '';
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  return `${Math.round(tokens / 1000)}k`;
};

export const ModelPickerModal: React.FC<ModelPickerModalProps> = ({
  modelsResponse,
  selectedModelId,
  onSelect,
  onTogglePin,
  onRefresh,
  onOpenProviders,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const queryInputRef = useRef<HTMLInputElement>(null);

  const sections = useMemo(() => {
    const all = modelsResponse?.models ?? [];
    const q = query.trim().toLowerCase();
    const filtered = q
      ? all.filter(
          (m) =>
            m.displayName.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q) ||
            m.provider.toLowerCase().includes(q),
        )
      : all;

    const pinned = filtered.filter((m) => m.pinned);
    const recent = filtered.filter((m) => !m.pinned && m.recent);
    const rest = filtered.filter((m) => !m.pinned && !m.recent);
    return [
      { label: 'Pinned', items: pinned },
      { label: 'Recent', items: recent },
      { label: 'All models', items: rest },
    ].filter((s) => s.items.length > 0);
  }, [modelsResponse, query]);

  const renderRow = (m: ModelInfo) => {
    const isSelected = m.id === selectedModelId;
    return (
      <div
        key={m.id}
        className={`fw-model-row ${isSelected ? 'selected' : ''}`}
        role="option"
        aria-selected={isSelected}
        tabIndex={0}
        onClick={() => {
          onSelect(m.id);
          onClose();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(m.id);
            onClose();
          }
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <ProviderLogo provider={m.provider} />
            <strong style={{ fontSize: 'var(--fw-text-sm)' }}>{m.displayName}</strong>
            <span className="fw-badge" style={{ fontSize: 'var(--fw-text-sm)', padding: '1px 6px' }}>
              {m.provider}
            </span>
            {m.supportsAgent && (
              <span className="fw-badge fw-badge-success" style={{ fontSize: 'var(--fw-text-sm)', padding: '1px 6px' }}>
                Agent
              </span>
            )}
            {m.vision && (
              <span className="fw-badge" title="Supports image input" style={{ padding: '1px 5px' }}>
                <EyeIcon size={10} />
              </span>
            )}
            {m.thinking && (
              <span className="fw-badge fw-badge-info" title="Supports reasoning" style={{ padding: '1px 5px' }}>
                <BrainIcon size={10} />
              </span>
            )}
          </div>
          <div className="fw-small fw-muted fw-tabular" style={{ marginTop: '2px' }}>
            {m.contextWindow > 0 ? `${fmtContext(m.contextWindow)} ctx` : ''}
            {m.costIn > 0 || m.costOut > 0
              ? ` · $${m.costIn}/$${m.costOut} per 1M`
              : m.id.startsWith('free:')
                ? 'Free tier (Chat mode)'
                : ''}
          </div>
        </div>
        <button
          type="button"
          className="fw-icon-btn"
          title={m.pinned ? 'Unpin model' : 'Pin model'}
          aria-label={m.pinned ? 'Unpin model' : 'Pin model'}
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(m.id);
          }}
        >
          <StarIcon size={13} filled={m.pinned} />
        </button>
      </div>
    );
  };

  return (
    <Modal
      title="Select AI model"
      onClose={onClose}
      size="lg"
      initialFocusRef={queryInputRef}
      footer={
        <>
          <button
            type="button"
            className="fw-btn"
            onClick={() => {
              onClose();
              onOpenProviders();
            }}
          >
            <PlugIcon size={13} />
            <span>Connect a provider...</span>
          </button>
          <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="fw-btn fw-btn-sm" onClick={onRefresh}>
              <RefreshIcon size={12} />
              <span>Refresh</span>
            </button>
          </div>
          <div className="fw-search-wrap">
            <span className="fw-search-icon">
              <SearchIcon size={12} />
            </span>
            <input
              ref={queryInputRef}
              type="text"
              className="fw-input fw-input-search"
              placeholder="Search models or providers..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </div>

          {sections.length === 0 ? (
            <div className="fw-empty">No models match your search.</div>
          ) : (
            sections.map((section) => (
              <div key={section.label} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <div className="fw-session-group-label" style={{ paddingLeft: '4px' }}>
                  {section.label}
                </div>
                {section.items.map(renderRow)}
              </div>
              ))
          )}
    </Modal>
  );
};
