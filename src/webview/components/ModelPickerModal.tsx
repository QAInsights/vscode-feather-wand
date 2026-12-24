import React, { useMemo, useRef, useState } from 'react';
import type { ModelInfo, ModelsResponse } from '../../daemon/types';
import { formatContext, formatModelPrice } from '../lib/providerDisplay';
import { ProviderLogo } from './ProviderLogo';
import { RefreshIcon, SearchIcon, StarIcon } from './Icons';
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
  const modelListRef = useRef<HTMLDivElement>(null);
  const allModels = modelsResponse?.models ?? [];

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? allModels.filter(
          (model) =>
            model.displayName.toLowerCase().includes(q) ||
            model.id.toLowerCase().includes(q) ||
            model.provider.toLowerCase().includes(q),
        )
      : allModels;

    const pinned = filtered.filter((model) => model.pinned);
    const recent = filtered.filter((model) => !model.pinned && model.recent);
    const rest = filtered.filter((model) => !model.pinned && !model.recent);
    return [
      { label: 'Pinned', items: pinned },
      { label: 'Recent', items: recent },
      { label: 'All models', items: rest },
    ].filter((section) => section.items.length > 0);
  }, [allModels, query]);

  const getModelRows = () =>
    Array.from(modelListRef.current?.querySelectorAll<HTMLElement>('.fw-model-row') ?? []);

  const focusFirstModel = () => getModelRows()[0]?.focus();

  const renderRow = (model: ModelInfo) => {
    const isSelected = model.id === selectedModelId;
    return (
      <div
        key={model.id}
        className={`fw-model-row${isSelected ? ' selected' : ''}${model.pinned ? ' pinned' : ''}`}
        role="option"
        aria-selected={isSelected}
        tabIndex={0}
        onClick={() => {
          onSelect(model.id);
          onClose();
        }}
        onKeyDown={(event) => {
          const rows = getModelRows();
          const currentIndex = rows.indexOf(event.currentTarget);
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            rows[Math.min(currentIndex + 1, rows.length - 1)]?.focus();
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            rows[Math.max(currentIndex - 1, 0)]?.focus();
          } else if (event.key === 'Home') {
            event.preventDefault();
            rows[0]?.focus();
          } else if (event.key === 'End') {
            event.preventDefault();
            rows[rows.length - 1]?.focus();
          } else if (
            (event.key === 'Enter' || event.key === ' ') &&
            event.target === event.currentTarget
          ) {
            event.preventDefault();
            onSelect(model.id);
            onClose();
          }
        }}
      >
        <span className="fw-model-logo">
          <ProviderLogo provider={model.provider} size={18} />
        </span>
        <span className="fw-model-name">
          <span className="fw-model-name-text" title={model.displayName}>{model.displayName}</span>
          {!model.supportsAgent && <span className="fw-model-chat-only">Chat only</span>}
        </span>
        <span className="fw-model-context fw-tabular">{formatContext(model.contextWindow)}</span>
        <span className="fw-model-price fw-tabular">{formatModelPrice(model)}</span>
        <button
          type="button"
          className="fw-icon-btn fw-model-pin"
          title={model.pinned ? 'Unpin model' : 'Pin model'}
          aria-label={model.pinned ? 'Unpin model' : 'Pin model'}
          onClick={(event) => {
            event.stopPropagation();
            onTogglePin(model.id);
          }}
        >
          <StarIcon size={13} filled={model.pinned} />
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
      headerActions={
        <button type="button" className="fw-btn fw-btn-sm" onClick={onRefresh}>
          <RefreshIcon size={12} />
          <span>Refresh</span>
        </button>
      }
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
            Connect a provider
          </button>
          <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="fw-search-wrap">
        <span className="fw-search-icon">
          <SearchIcon size={12} />
        </span>
        <input
          ref={queryInputRef}
          type="text"
          className="fw-input fw-input-search"
          placeholder="Search models"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              focusFirstModel();
            }
          }}
        />
      </div>

      <div className="fw-model-results">
        {allModels.length > 0 && (
          <div className="fw-model-column-header">
            <span />
            <span>Model</span>
            <span className="fw-model-context fw-tabular">Context</span>
            <span className="fw-model-price fw-tabular">
              <span className="fw-model-price-long">Price / 1M tokens</span>
              <span className="fw-model-price-short">$ / 1M</span>
            </span>
            <span />
          </div>
        )}
        <div className="fw-model-list" role="listbox" aria-label="Models" ref={modelListRef}>
          {sections.map((section) => (
            <div className="fw-model-group" key={section.label} role="group" aria-label={section.label}>
              <div className="fw-model-group-label">{section.label}</div>
              {section.items.map(renderRow)}
            </div>
          ))}
        </div>
        {allModels.length === 0 ? (
          <div className="fw-empty">No models yet. Connect a provider to get started.</div>
        ) : sections.length === 0 ? (
          <div className="fw-empty">No models match your search.</div>
        ) : null}
      </div>
    </Modal>
  );
};
