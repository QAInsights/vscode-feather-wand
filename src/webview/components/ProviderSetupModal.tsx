import React, { useEffect, useState } from 'react';
import type { ProvidersResponse } from '../../daemon/types';
import { ProviderLogo } from './ProviderLogo';
import { CheckIcon, CloseIcon, PlugIcon } from './Icons';

export interface ProviderTestResult {
  ok: boolean;
  outcome: string;
  modelCount: number;
  reason: string;
}

interface ProviderSetupModalProps {
  providersResponse: ProvidersResponse | null;
  testResult: ProviderTestResult | null;
  onTest: (payload: { id: string; apiKey?: string; baseUrl?: string; port?: number }) => void;
  onSave: (payload: {
    id: string;
    apiKey?: string;
    baseUrl?: string;
    extraHeaders?: string;
    models?: string;
    port?: number;
  }) => void;
  onClose: () => void;
}

export const ProviderSetupModal: React.FC<ProviderSetupModalProps> = ({
  providersResponse,
  testResult,
  onTest,
  onSave,
  onClose,
}) => {
  const providers = providersResponse?.providers ?? [];
  const [selectedId, setSelectedId] = useState<string>(providers[0]?.id ?? 'ANTHROPIC');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [extraHeaders, setExtraHeaders] = useState('');
  const [models, setModels] = useState('');
  const [port, setPort] = useState('11434');

  const selected = providers.find((p) => p.id === selectedId) ?? providers[0];

  useEffect(() => {
    if (!selected) return;
    setApiKey('');
    setBaseUrl(selected.baseUrl ?? '');
    setModels(selected.models ?? '');
    setPort(selected.port ?? '11434');
    setExtraHeaders('');
  }, [selectedId, selected?.id]);

  const showGatewayFields = selected?.id === 'OPENAI' || selected?.id === 'ANTHROPIC';
  const showOllamaFields = selected?.id === 'OLLAMA';

  return (
    <div className="fw-modal-backdrop" role="dialog" aria-modal="true" aria-label="Connect a provider" onClick={onClose}>
      <div className="fw-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            <PlugIcon size={15} />
            <span>Connect a provider</span>
          </div>
          <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        <div className="fw-modal-body">
          <div className="fw-provider-layout">
            <div className="fw-provider-list">
              {providers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`fw-provider-item ${selected?.id === p.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(p.id)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                    <ProviderLogo provider={p.id} />
                    <span>{p.displayName}</span>
                  </span>
                  {p.configured && (
                    <span className="fw-badge fw-badge-success" style={{ padding: '1px 5px', fontSize: '10px' }}>
                      <CheckIcon size={10} />
                    </span>
                  )}
                </button>
              ))}
            </div>

            {selected ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '13.5px' }}>{selected.displayName}</div>
                  <div className="fw-small fw-muted" style={{ marginTop: '2px' }}>
                    {selected.description}
                  </div>
                </div>

                {selected.requiresKey && (
                  <div className="fw-field">
                    <label htmlFor="fw-api-key">API key ({selected.keyProperty})</label>
                    <input
                      id="fw-api-key"
                      type="password"
                      className="fw-input"
                      placeholder={selected.configured ? 'Leave blank to keep existing key' : 'Enter API key'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                    />
                  </div>
                )}

                {(showGatewayFields || showOllamaFields) && (
                  <div className="fw-field">
                    <label htmlFor="fw-base-url">{showOllamaFields ? 'Ollama host URL' : 'Custom gateway base URL (optional)'}</label>
                    <input
                      id="fw-base-url"
                      type="text"
                      className="fw-input"
                      placeholder={showOllamaFields ? 'http://localhost' : 'https://...'}
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                    />
                  </div>
                )}

                {showOllamaFields && (
                  <div className="fw-field">
                    <label htmlFor="fw-ollama-port">Port</label>
                    <input
                      id="fw-ollama-port"
                      type="number"
                      className="fw-input"
                      value={port}
                      onChange={(e) => setPort(e.target.value)}
                    />
                  </div>
                )}

                {showGatewayFields && (
                  <>
                    <div className="fw-field">
                      <label htmlFor="fw-models">Model IDs override (optional, comma-separated)</label>
                      <input
                        id="fw-models"
                        type="text"
                        className="fw-input"
                        placeholder="e.g. gpt-4o, claude-sonnet-4"
                        value={models}
                        onChange={(e) => setModels(e.target.value)}
                      />
                    </div>
                    <div className="fw-field">
                      <label htmlFor="fw-headers">Extra headers (optional)</label>
                      <input
                        id="fw-headers"
                        type="text"
                        className="fw-input"
                        placeholder="Header: value"
                        value={extraHeaders}
                        onChange={(e) => setExtraHeaders(e.target.value)}
                      />
                    </div>
                  </>
                )}

                {testResult && (
                  <div
                    className={`fw-banner ${testResult.ok ? 'fw-banner-info' : 'fw-banner-error'}`}
                    style={{ borderRadius: 'var(--fw-radius-sm)' }}
                  >
                    <span>
                      {testResult.ok
                        ? `Connected (${testResult.modelCount} models found)`
                        : `${testResult.outcome}: ${testResult.reason}`}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                  <button
                    type="button"
                    className="fw-btn"
                    onClick={() =>
                      onTest({
                        id: selected.id,
                        apiKey: apiKey || undefined,
                        baseUrl: baseUrl || undefined,
                        port: showOllamaFields ? Number(port) : undefined,
                      })
                    }
                  >
                    Test connection
                  </button>
                  <button
                    type="button"
                    className="fw-btn fw-btn-primary"
                    onClick={() =>
                      onSave({
                        id: selected.id,
                        apiKey: apiKey || undefined,
                        baseUrl: baseUrl || undefined,
                        extraHeaders: extraHeaders || undefined,
                        models: models || undefined,
                        port: showOllamaFields ? Number(port) : undefined,
                      })
                    }
                  >
                    Save and connect
                  </button>
                </div>

                {providersResponse?.propertiesPath && (
                  <div className="fw-small fw-muted fw-tabular" style={{ marginTop: 'auto' }}>
                    Persists to: {providersResponse.propertiesPath}
                  </div>
                )}
              </div>
            ) : (
              <div className="fw-empty">Start the Feather Wand daemon to configure providers.</div>
            )}
          </div>
        </div>

        <div className="fw-modal-footer">
          <span className="fw-small fw-muted">Keys stay on your machine inside JMeter user.properties.</span>
          <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
