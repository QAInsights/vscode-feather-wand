import React, { useEffect, useState } from 'react';
import type { ProvidersResponse } from '../../../daemon/types';
import { describeProviderTest, type ProviderTestResult } from '../../lib/providerTestMessage';
import { providerState } from '../../lib/providerDisplay';
import { ProviderLogo } from '../ProviderLogo';
import { SettingsPage } from './SettingsPage';

interface ProvidersSettingsProps {
  providersResponse: ProvidersResponse | null;
  testResult: { providerId: string; result: ProviderTestResult } | null;
  testing: boolean;
  onTest: (payload: { id: string; apiKey?: string; baseUrl?: string; port?: number }) => void;
  onSave: (payload: {
    id: string;
    apiKey?: string;
    baseUrl?: string;
    extraHeaders?: string;
    models?: string;
    port?: number;
  }) => void;
}

export const ProvidersSettings: React.FC<ProvidersSettingsProps> = ({
  providersResponse,
  testResult,
  testing,
  onTest,
  onSave,
}) => {
  const providers = providersResponse?.providers ?? [];
  const [selectedId, setSelectedId] = useState<string>(providers[0]?.id ?? 'ANTHROPIC');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [extraHeaders, setExtraHeaders] = useState('');
  const [models, setModels] = useState('');
  const [port, setPort] = useState('11434');

  const selected = providers.find((provider) => provider.id === selectedId) ?? providers[0];
  const showGatewayFields = selected?.id === 'OPENAI' || selected?.id === 'ANTHROPIC';
  const showOllamaFields = selected?.id === 'OLLAMA';

  useEffect(() => {
    if (!selected) return;
    setApiKey('');
    setBaseUrl(selected.baseUrl ?? '');
    setModels(selected.models ?? '');
    setPort(selected.port ?? '11434');
    setExtraHeaders('');
  }, [selectedId, selected?.id]);

  const saveSelected = () => {
    if (!selected) return;
    onSave({
      id: selected.id,
      apiKey: apiKey || undefined,
      baseUrl: baseUrl || undefined,
      extraHeaders: extraHeaders || undefined,
      models: models || undefined,
      port: showOllamaFields ? Number(port) : undefined,
    });
  };

  const testSelected = () => {
    if (!selected) return;
    onTest({
      id: selected.id,
      apiKey: apiKey || undefined,
      baseUrl: baseUrl || undefined,
      port: showOllamaFields ? Number(port) : undefined,
    });
  };

  const title = selected ? (
    <span className="fw-connector-heading">
      <ProviderLogo provider={selected.id} size={28} />
      <span className="fw-connector-heading-copy">
        <span className="fw-connector-heading-name">{selected.displayName}</span>
        <span className="fw-connector-heading-summary">{selected.description}</span>
      </span>
    </span>
  ) : (
    'AI providers'
  );

  const footer = selected?.id === 'FREE'
    ? selected.configured
      ? undefined
      : (
          <div className="fw-connector-footer">
            <span />
            <div className="fw-connector-footer-actions">
              <button type="button" className="fw-btn fw-btn-primary" onClick={() => onSave({ id: 'FREE' })}>
                Turn on
              </button>
            </div>
          </div>
        )
    : selected
      ? (
          <div className="fw-connector-footer">
            <span />
            <div className="fw-connector-footer-actions">
              <button type="button" className="fw-btn" disabled={testing} onClick={testSelected}>
                {testing ? 'Checking…' : 'Check connection'}
              </button>
              <button type="button" className="fw-btn fw-btn-primary" onClick={saveSelected}>
                Save
              </button>
            </div>
          </div>
        )
      : undefined;

  return (
    <SettingsPage
      title={title}
      headerActions={
        selected?.requiresKey && selected.consoleUrl ? (
          <a className="fw-connector-help-link" href={selected.consoleUrl}>
            Get a key
          </a>
        ) : undefined
      }
      bodyClassName="fw-settings-providers-body"
      footer={footer}
    >
      <div className="fw-settings-providers-layout">
        <nav className="fw-settings-providers-list" aria-label="AI providers">
          {providers.map((provider) => {
            const state = providerState(provider, testResult);
            return (
              <button
                key={provider.id}
                type="button"
                className={`fw-connector-row${selected?.id === provider.id ? ' active' : ''}`}
                aria-pressed={selected?.id === provider.id}
                onClick={() => setSelectedId(provider.id)}
              >
                <ProviderLogo provider={provider.id} size={20} />
                <span className="fw-connector-row-copy">
                  <span className="fw-connector-row-name">
                    <span className="fw-connector-row-title">{provider.displayName}</span>
                    {state && <span className="fw-connector-row-state">{state}</span>}
                  </span>
                  <span className="fw-connector-row-summary">{provider.hint}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="fw-settings-providers-form">
          {selected ? (
            <>
              {selected.id === 'FREE' ? (
                <p className="fw-provider-free-copy">
                  Free messages each month, no key needed. Works in Chat mode. Connect a provider for Agent mode and unlimited use.
                </p>
              ) : (
                <>
                  {selected.requiresKey && (
                    <label className="fw-field">
                      <span className="fw-connector-field-label">API key</span>
                      <input
                        type="password"
                        className="fw-input"
                        placeholder="Paste your key"
                        value={apiKey}
                        onChange={(event) => setApiKey(event.target.value)}
                      />
                      {selected.configured && (
                        <span className="fw-connector-field-help">Saved. Leave blank to keep it.</span>
                      )}
                    </label>
                  )}

                  {showOllamaFields && (
                    <>
                      <label className="fw-field">
                        <span className="fw-connector-field-label">Host</span>
                        <input
                          type="text"
                          className="fw-input"
                          placeholder="http://localhost"
                          value={baseUrl}
                          onChange={(event) => setBaseUrl(event.target.value)}
                        />
                      </label>
                      <label className="fw-field">
                        <span className="fw-connector-field-label">Port</span>
                        <input
                          type="number"
                          className="fw-input"
                          value={port}
                          onChange={(event) => setPort(event.target.value)}
                        />
                      </label>
                    </>
                  )}

                  {showGatewayFields && (
                    <details
                      key={selected.id}
                      className="fw-connector-advanced"
                      open={Boolean(selected.baseUrl || selected.models)}
                    >
                      <summary>Gateway and model options</summary>
                      <label className="fw-field">
                        <span className="fw-connector-field-label">Gateway address</span>
                        <input
                          type="text"
                          className="fw-input"
                          placeholder="https://…"
                          value={baseUrl}
                          onChange={(event) => setBaseUrl(event.target.value)}
                        />
                        <span className="fw-connector-field-help">
                          Leave blank to use {selected.displayName} directly.
                        </span>
                      </label>
                      <label className="fw-field">
                        <span className="fw-connector-field-label">Model IDs</span>
                        <input
                          type="text"
                          className="fw-input"
                          value={models}
                          onChange={(event) => setModels(event.target.value)}
                        />
                        <span className="fw-connector-field-help">
                          Comma-separated. Leave blank to use the provider&apos;s list.
                        </span>
                      </label>
                      <label className="fw-field">
                        <span className="fw-connector-field-label">Extra headers</span>
                        <input
                          type="text"
                          className="fw-input"
                          placeholder="Header: value"
                          value={extraHeaders}
                          onChange={(event) => setExtraHeaders(event.target.value)}
                        />
                      </label>
                    </details>
                  )}
                </>
              )}

              {testResult?.providerId === selected.id && (
                <div
                  className={`fw-banner ${testResult.result.ok ? 'fw-banner-info' : 'fw-banner-error'}`}
                  role={testResult.result.ok ? 'status' : 'alert'}
                >
                  <span>{describeProviderTest(testResult.result, selected.id, selected.displayName)}</span>
                </div>
              )}
            </>
          ) : (
            <div className="fw-empty">Start the Feather Wand daemon to configure providers.</div>
          )}
          <div className="fw-provider-storage-note fw-small fw-muted">
            Keys are saved in JMeter&apos;s user.properties on this computer.
          </div>
        </div>
      </div>
    </SettingsPage>
  );
};
