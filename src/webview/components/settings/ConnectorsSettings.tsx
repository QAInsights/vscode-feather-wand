import React, { useEffect, useMemo, useState } from 'react';
import type {
  ConnectorConfigItem,
  ConnectorPreset,
  ConnectorsResponse,
  ConnectorTestResult,
} from '../../../daemon/types';
import { decodeBasicCredentials, encodeBasicCredentials } from '../../lib/basicCredentials';
import { allowedToolsPayload, connectorFieldLabel, initialAllowed } from '../../lib/connectorTools';
import { ConnectorLogo } from '../ConnectorLogo';
import { CheckIcon, TrashIcon } from '../Icons';
import { SettingsPage } from './SettingsPage';
import { SettingRow } from './SettingRow';
import { Switch } from './Switch';

interface ConnectorsSettingsProps {
  data: ConnectorsResponse | null;
  testResult: ConnectorTestResult | null;
  testing: boolean;
  saveError?: string | null;
  onTest: (payload: {
    id: string;
    name: string;
    command: string;
    enabled: boolean;
    environment: Record<string, string>;
  }) => void;
  onSave: (payload: {
    id: string;
    name: string;
    command: string;
    enabled: boolean;
    environment: Record<string, string>;
    allowedTools?: string[] | null;
    create?: boolean;
  }) => void;
  onRemove: (id: string, name: string) => void;
}

const CONNECTOR_FORM_ID = 'fw-connectors-settings-form';
const EMPTY_PRESETS: ConnectorPreset[] = [];
const EMPTY_CONNECTORS: ConnectorConfigItem[] = [];

export const ConnectorsSettings: React.FC<ConnectorsSettingsProps> = ({
  data,
  testResult,
  testing,
  saveError,
  onTest,
  onSave,
  onRemove,
}) => {
  const presets = data?.presets ?? EMPTY_PRESETS;
  const savedConnectors = data?.connectors ?? EMPTY_CONNECTORS;

  const entries = useMemo(() => {
    const namedPresets = presets.filter((preset) => preset.id !== '');
    const customPreset = presets.find((preset) => preset.id === '') ?? null;
    const namedIds = new Set(namedPresets.map((preset) => preset.id));
    const customSaved = savedConnectors.filter((connector) => !namedIds.has(connector.id));
    return { namedPresets, customSaved, customPreset };
  }, [presets, savedConnectors]);

  const [selectedKey, setSelectedKey] = useState('grafana');
  const [id, setId] = useState('grafana');
  const [name, setName] = useState('Grafana');
  const [command, setCommand] = useState('uvx mcp-grafana');
  const [enabled, setEnabled] = useState(true);
  const [envMap, setEnvMap] = useState<Record<string, string>>({});
  const [userMap, setUserMap] = useState<Record<string, string>>({});
  const [rawEnvText, setRawEnvText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [testTargetKey, setTestTargetKey] = useState<string | null>(null);
  const [checkedTools, setCheckedTools] = useState<Set<string>>(() => new Set());
  const [toolsTouched, setToolsTouched] = useState(false);

  const selectedPreset: ConnectorPreset | null = useMemo(() => {
    if (selectedKey === '__custom__') return entries.customPreset;
    return entries.namedPresets.find((preset) => preset.id === selectedKey) ?? entries.customPreset;
  }, [entries, selectedKey]);

  const existingSaved: ConnectorConfigItem | null = useMemo(() => {
    if (selectedKey === '__custom__') return null;
    return savedConnectors.find((connector) => connector.id === selectedKey) ?? null;
  }, [savedConnectors, selectedKey]);

  const shownTestResult = testTargetKey === selectedKey ? testResult : null;
  const tools = shownTestResult?.ok ? shownTestResult.tools ?? [] : [];
  const isCustomConnector =
    selectedKey === '__custom__' || !entries.namedPresets.some((preset) => preset.id === selectedKey);
  const checkingCurrent = testing && testTargetKey === selectedKey;

  useEffect(() => {
    setToolsTouched(false);
  }, [selectedKey]);

  useEffect(() => {
    setLocalError(null);
    if (selectedKey === '__custom__') {
      setId('');
      setName('');
      setCommand('');
      setEnabled(true);
      setEnvMap({});
      setUserMap({});
      setRawEnvText('');
      return;
    }

    const existing = savedConnectors.find((connector) => connector.id === selectedKey) ?? null;
    const preset = entries.namedPresets.find((item) => item.id === selectedKey) ?? null;
    setId(existing?.id ?? preset?.id ?? selectedKey);
    setName(existing?.name ?? preset?.name ?? selectedKey);
    setCommand(existing?.command ?? preset?.command ?? '');
    setEnabled(existing ? existing.enabled : true);

    const nextEnv: Record<string, string> = {};
    if (existing) {
      Object.assign(nextEnv, existing.environment);
    }
    const nextUsers: Record<string, string> = {};
    for (const variable of preset?.environment ?? []) {
      if (!variable.userLabel) continue;
      const stored = nextEnv[variable.name];
      if (stored?.startsWith('Basic ')) {
        const credentials = decodeBasicCredentials(stored);
        if (credentials) {
          nextUsers[variable.name] = credentials.user;
          nextEnv[variable.name] = credentials.secret;
        }
      }
    }
    setEnvMap(nextEnv);
    setUserMap(nextUsers);
    setRawEnvText(
      preset
        ? ''
        : Object.entries(nextEnv)
            .map(([key, value]) => `${key}=${value}`)
            .join('\n'),
    );
  }, [selectedKey, savedConnectors, entries.namedPresets]);

  useEffect(() => {
    setToolsTouched(false);
    if (shownTestResult?.ok) {
      setCheckedTools(initialAllowed(tools, existingSaved?.allowedTools ?? null));
    }
  }, [shownTestResult, existingSaved?.allowedTools]);

  const invalidateTestResult = () => {
    setTestTargetKey(null);
    setToolsTouched(false);
  };

  const buildPayload = () => {
    setLocalError(null);
    const isPreset = Boolean(selectedPreset && selectedPreset.id !== '');
    const finalEnv: Record<string, string> = {};
    if (isPreset && selectedPreset) {
      const declaredKeys = new Set(selectedPreset.environment.map((variable) => variable.name));
      for (const [key, value] of Object.entries(envMap)) {
        if (!declaredKeys.has(key) && value) {
          finalEnv[key] = value;
        }
      }
      for (const variable of selectedPreset.environment) {
        const value = (envMap[variable.name] ?? '').trim();
        const user = (userMap[variable.name] ?? '').trim();
        if (variable.userLabel && user && (!value || value === '__KEEP_SECRET__')) {
          setLocalError(`Enter the API token that goes with ${user}.`);
          return null;
        }
        if (value) {
          if (value === '__KEEP_SECRET__') {
            finalEnv[variable.name] = value;
          } else if (variable.userLabel && user) {
            finalEnv[variable.name] = encodeBasicCredentials(user, value);
          } else if (variable.prefix && !value.startsWith(variable.prefix)) {
            finalEnv[variable.name] = `${variable.prefix}${value}`;
          } else {
            finalEnv[variable.name] = value;
          }
        }
      }
    } else {
      for (const line of rawEnvText.split('\n')) {
        const index = line.indexOf('=');
        if (index > 0) {
          const key = line.slice(0, index).trim();
          const value = line.slice(index + 1).trim();
          if (key && value) finalEnv[key] = value;
        }
      }
    }
    return {
      id: id.trim().toLowerCase(),
      name: name.trim() || id.trim(),
      command: command.trim(),
      enabled,
      environment: finalEnv,
    };
  };

  const handleTest = () => {
    const payload = buildPayload();
    if (!payload) return;
    setTestTargetKey(selectedKey);
    onTest(payload);
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    const payload = buildPayload();
    if (!payload) return;
    if (selectedKey === '__custom__') {
      if (!/^[a-z0-9]{1,24}$/.test(payload.id)) {
        setLocalError('Connector ID must be 1–24 lowercase letters or digits.');
        return;
      }
      if (entries.namedPresets.some((preset) => preset.id === payload.id)) {
        setLocalError(`'${payload.id}' is reserved for a built-in preset. Choose a different ID.`);
        return;
      }
      if (savedConnectors.some((connector) => connector.id === payload.id)) {
        setLocalError(`Connector '${payload.id}' already exists. Select it from the list to edit or choose a different ID.`);
        return;
      }
      setLocalError(null);
      onSave({
        ...payload,
        ...(shownTestResult?.ok && toolsTouched
          ? { allowedTools: allowedToolsPayload(tools, checkedTools, existingSaved?.allowedTools ?? null) }
          : {}),
        create: true,
      });
      return;
    }
    setLocalError(null);
    onSave({
      ...payload,
      ...(shownTestResult?.ok && toolsTouched
        ? { allowedTools: allowedToolsPayload(tools, checkedTools, existingSaved?.allowedTools ?? null) }
        : {}),
      create: false,
    });
  };

  const detailName = name || selectedPreset?.name || 'Custom MCP server';
  const detailSummary = selectedPreset?.summary;

  return (
    <SettingsPage
      title={
        <span className="fw-connector-heading">
          <ConnectorLogo id={id || selectedPreset?.id || ''} size={28} />
          <span className="fw-connector-heading-copy">
            <span className="fw-connector-heading-name">{detailName}</span>
            {detailSummary && <span className="fw-connector-heading-summary">{detailSummary}</span>}
          </span>
        </span>
      }
      headerActions={
        selectedPreset?.helpLabel && selectedPreset.helpUrl ? (
          <a className="fw-connector-help-link" href={selectedPreset.helpUrl}>
            {selectedPreset.helpLabel}
          </a>
        ) : undefined
      }
      bodyClassName="fw-settings-connectors-body"
      footer={
        <div className="fw-connector-footer">
          <div className="fw-connector-footer-remove">
            {existingSaved && (
              <button
                type="button"
                className="fw-btn fw-btn-ghost fw-btn-sm"
                onClick={() => onRemove(existingSaved.id, existingSaved.name)}
              >
                <TrashIcon size={12} />
                <span>Remove</span>
              </button>
            )}
          </div>
          <div className="fw-connector-footer-actions">
            <button
              type="button"
              className="fw-btn fw-btn-sm"
              disabled={testing || !command.trim() || !id.trim()}
              onClick={handleTest}
            >
              {checkingCurrent ? 'Checking…' : 'Check connection'}
            </button>
            <button
              type="submit"
              form={CONNECTOR_FORM_ID}
              className="fw-btn fw-btn-primary fw-btn-sm"
              disabled={!command.trim() || !id.trim()}
            >
              Save
            </button>
          </div>
        </div>
      }
    >
      <div className="fw-settings-connectors-layout">
        <div className="fw-settings-connectors-list" aria-label="Connectors">
          {entries.namedPresets.map((preset) => {
            const saved = savedConnectors.find((connector) => connector.id === preset.id);
            return (
              <button
                key={preset.id}
                type="button"
                className={`fw-connector-row${selectedKey === preset.id ? ' active' : ''}`}
                aria-pressed={selectedKey === preset.id}
                onClick={() => setSelectedKey(preset.id)}
              >
                <ConnectorLogo id={preset.id} size={20} />
                <span className="fw-connector-row-copy">
                  <span className="fw-connector-row-name">
                    <span className="fw-connector-row-title">{preset.name}</span>
                    {saved && (
                      <span className="fw-connector-row-state">{saved.enabled ? 'On' : 'Off'}</span>
                    )}
                  </span>
                  <span className="fw-connector-row-summary">{preset.summary}</span>
                </span>
              </button>
            );
          })}

          {entries.customSaved.length > 0 && <div className="fw-connector-list-separator" />}

          {entries.customSaved.map((connector) => (
            <button
              key={connector.id}
              type="button"
              className={`fw-connector-row${selectedKey === connector.id ? ' active' : ''}`}
              aria-pressed={selectedKey === connector.id}
              onClick={() => setSelectedKey(connector.id)}
            >
              <ConnectorLogo id={connector.id} size={20} />
              <span className="fw-connector-row-copy">
                <span className="fw-connector-row-name">
                  <span className="fw-connector-row-title">{connector.name}</span>
                  <span className="fw-connector-row-state">{connector.enabled ? 'On' : 'Off'}</span>
                </span>
                <span className="fw-connector-row-summary">
                  {connector.remote ? 'Remote MCP server' : 'Custom MCP server'}
                </span>
              </span>
            </button>
          ))}

          <div className="fw-connector-list-separator" />
          <button
            type="button"
            className={`fw-connector-row fw-connector-add-row${selectedKey === '__custom__' ? ' active' : ''}`}
            aria-pressed={selectedKey === '__custom__'}
            onClick={() => setSelectedKey('__custom__')}
          >
            <ConnectorLogo id="" size={20} />
            <span className="fw-connector-row-name">Add custom server</span>
          </button>
        </div>

        <form
          id={CONNECTOR_FORM_ID}
          className="fw-settings-connectors-form"
          onSubmit={handleSave}
        >
          {selectedPreset?.hint && (
            <ol className="fw-connector-steps">
              {selectedPreset.hint
                .split('\n')
                .map((step) => step.trim())
                .filter(Boolean)
                .map((step, index) => (
                  <li key={`${index}-${step}`}>{step}</li>
                ))}
            </ol>
          )}

          {isCustomConnector && (
            <div className="fw-connector-identity">
              <label className="fw-field">
                <span className="fw-connector-field-label">ID</span>
                <input
                  type="text"
                  className="fw-input"
                  value={id}
                  disabled={Boolean(existingSaved)}
                  onChange={(event) => {
                    setId(event.target.value);
                    setLocalError(null);
                  }}
                  placeholder="datadog"
                  required
                />
                <span className="fw-connector-field-help">Lowercase letters and digits.</span>
              </label>
              <label className="fw-field">
                <span className="fw-connector-field-label">Name</span>
                <input
                  type="text"
                  className="fw-input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Datadog"
                  required
                />
              </label>
            </div>
          )}

          {isCustomConnector && (
            <label className="fw-field">
              <span className="fw-connector-field-label">Command or https URL</span>
              <input
                type="text"
                className="fw-input fw-mono"
                value={command}
                onChange={(event) => {
                  setCommand(event.target.value);
                  invalidateTestResult();
                }}
                placeholder="uvx mcp-server or https://..."
                required
              />
            </label>
          )}

          {selectedPreset && selectedPreset.id !== '' ? (
            selectedPreset.environment.map((variable) => {
              const rawValue = envMap[variable.name] ?? '';
              const isKeptSecret = rawValue === '__KEEP_SECRET__';
              const savedSecret = Boolean(existingSaved?.secretKeys.includes(variable.name));
              return (
                <React.Fragment key={variable.name}>
                  {variable.userLabel && (
                    <label className="fw-field">
                      <span className="fw-connector-field-label">{variable.userLabel}</span>
                      <input
                        type="text"
                        className="fw-input"
                        value={userMap[variable.name] ?? ''}
                        onChange={(event) => {
                          setUserMap((previous) => ({ ...previous, [variable.name]: event.target.value }));
                          setLocalError(null);
                          invalidateTestResult();
                        }}
                        placeholder={variable.userLabel}
                      />
                    </label>
                  )}
                  <label className="fw-field">
                    <span className="fw-connector-field-label">{connectorFieldLabel(variable)}</span>
                    <input
                      type={variable.secret ? 'password' : 'text'}
                      className="fw-input fw-mono"
                      value={isKeptSecret ? '' : rawValue}
                      onChange={(event) => {
                        setEnvMap((previous) => ({
                          ...previous,
                          [variable.name]:
                            event.target.value ||
                            (existingSaved?.secretKeys.includes(variable.name) ? '__KEEP_SECRET__' : ''),
                        }));
                        invalidateTestResult();
                      }}
                      placeholder={savedSecret ? 'Saved' : variable.placeholder}
                    />
                    {savedSecret && (
                      <span className="fw-connector-field-help">Saved. Leave blank to keep it.</span>
                    )}
                  </label>
                </React.Fragment>
              );
            })
          ) : (
            <label className="fw-field">
              <span className="fw-connector-field-label">Environment variables / HTTP headers</span>
              <span className="fw-connector-field-help">Enter one KEY=VALUE pair per line.</span>
              <textarea
                className="fw-input fw-mono fw-connector-env-input"
                rows={4}
                value={rawEnvText}
                onChange={(event) => {
                  setRawEnvText(event.target.value);
                  invalidateTestResult();
                }}
                placeholder="Authorization=Bearer ..."
              />
            </label>
          )}

          {!isCustomConnector && (
            <details className="fw-connector-advanced">
              <summary>Server address</summary>
              <label className="fw-field">
                <span className="fw-connector-field-label">Command or https URL</span>
                <input
                  type="text"
                  className="fw-input fw-mono"
                  value={command}
                  onChange={(event) => {
                    setCommand(event.target.value);
                    invalidateTestResult();
                  }}
                  placeholder="uvx mcp-server or https://..."
                  required
                />
              </label>
            </details>
          )}

          <SettingRow
            id="fw-connector-enabled-label"
            label="Use in Agent mode"
            control={
              <Switch
                checked={enabled}
                labelId="fw-connector-enabled-label"
                onChange={setEnabled}
              />
            }
          />

          {shownTestResult?.ok && (
            <div className="fw-connector-test-results">
              <div className="fw-connector-connected">
                <CheckIcon size={13} />
                <strong>Connected. {tools.length} {tools.length === 1 ? 'tool' : 'tools'} found.</strong>
              </div>
              <div className="fw-connector-tool-actions">
                <button
                  type="button"
                  className="fw-connector-text-button"
                  onClick={() => {
                    setCheckedTools(new Set(tools.map((tool) => tool.name)));
                    setToolsTouched(true);
                  }}
                >
                  Select all
                </button>
                <button
                  type="button"
                  className="fw-connector-text-button"
                  onClick={() => {
                    setCheckedTools(new Set());
                    setToolsTouched(true);
                  }}
                >
                  Clear
                </button>
              </div>
              <div
                className="fw-connector-tool-list"
                role="region"
                aria-label="Available tools"
                tabIndex={0}
              >
                {tools.map((tool) => (
                  <label className="fw-connector-tool-row" key={tool.name}>
                    <input
                      type="checkbox"
                      checked={checkedTools.has(tool.name)}
                      onChange={(event) => {
                        setToolsTouched(true);
                        setCheckedTools((previous) => {
                          const next = new Set(previous);
                          if (event.target.checked) next.add(tool.name);
                          else next.delete(tool.name);
                          return next;
                        });
                      }}
                    />
                    <span className="fw-connector-tool-copy">
                      <span className="fw-connector-tool-name fw-mono">{tool.name}</span>
                      <span className="fw-connector-tool-description">{tool.description}</span>
                    </span>
                    <span className={`fw-connector-tool-access ${tool.readOnly ? 'read' : 'write'}`}>
                      {tool.readOnly ? 'Reads' : 'Writes'}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {shownTestResult && !shownTestResult.ok && (
            <div className="fw-banner fw-banner-error" role="alert">
              <span>{shownTestResult.error ?? 'Connection test failed'}</span>
            </div>
          )}

          {(localError || saveError) && (
            <div className="fw-banner fw-banner-error" role="alert">
              <span>{localError || saveError}</span>
            </div>
          )}
        </form>
      </div>
    </SettingsPage>
  );
};
