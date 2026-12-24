import React, { useEffect, useMemo, useState } from 'react';
import type {
  ConnectorConfigItem,
  ConnectorPreset,
  ConnectorsResponse,
  ConnectorTestResult,
} from '../../daemon/types';
import { decodeBasicCredentials, encodeBasicCredentials } from '../lib/basicCredentials';
import { CheckIcon, CloseIcon, PlugIcon, PlusIcon, TrashIcon } from './Icons';

interface ConnectorsModalProps {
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
    create?: boolean;
  }) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

export const ConnectorsModal: React.FC<ConnectorsModalProps> = ({
  data,
  testResult,
  testing,
  saveError,
  onTest,
  onSave,
  onRemove,
  onClose,
}) => {
  const presets = data?.presets ?? [];
  const savedConnectors = data?.connectors ?? [];

  const entries = useMemo(() => {
    const namedPresets = presets.filter((p) => p.id !== '');
    const customPreset = presets.find((p) => p.id === '') ?? null;
    const namedIds = new Set(namedPresets.map((p) => p.id));
    const customSaved = savedConnectors.filter((c) => !namedIds.has(c.id));
    return { namedPresets, customSaved, customPreset };
  }, [presets, savedConnectors]);

  const [selectedKey, setSelectedKey] = useState<string>('grafana');
  const [id, setId] = useState('grafana');
  const [name, setName] = useState('Grafana');
  const [command, setCommand] = useState('uvx mcp-grafana');
  const [enabled, setEnabled] = useState(true);
  const [envMap, setEnvMap] = useState<Record<string, string>>({});
  const [userMap, setUserMap] = useState<Record<string, string>>({});
  const [rawEnvText, setRawEnvText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const selectedPreset: ConnectorPreset | null = useMemo(() => {
    if (selectedKey === '__custom__') return entries.customPreset;
    return entries.namedPresets.find((p) => p.id === selectedKey) ?? entries.customPreset;
  }, [entries, selectedKey]);

  const existingSaved: ConnectorConfigItem | null = useMemo(() => {
    if (selectedKey === '__custom__') return null;
    return savedConnectors.find((c) => c.id === selectedKey) ?? null;
  }, [savedConnectors, selectedKey]);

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
    const existing = savedConnectors.find((c) => c.id === selectedKey) ?? null;
    const preset = entries.namedPresets.find((p) => p.id === selectedKey) ?? null;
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
    if (!preset) {
      setRawEnvText(
        Object.entries(nextEnv)
          .map(([k, v]) => `${k}=${v}`)
          .join('\n'),
      );
    }
  }, [selectedKey, savedConnectors, entries.namedPresets]);

  const buildPayload = () => {
    setLocalError(null);
    const isPreset = Boolean(selectedPreset && selectedPreset.id !== '');
    const finalEnv: Record<string, string> = {};
    if (isPreset && selectedPreset) {
      const declaredKeys = new Set(selectedPreset.environment.map((v) => v.name));
      // Preserve any extra environment variables / HTTP headers not declared by the preset
      for (const [k, v] of Object.entries(envMap)) {
        if (!declaredKeys.has(k) && v) {
          finalEnv[k] = v;
        }
      }
      for (const v of selectedPreset.environment) {
        const val = (envMap[v.name] ?? '').trim();
        const user = (userMap[v.name] ?? '').trim();
        if (v.userLabel && user && (!val || val === '__KEEP_SECRET__')) {
          setLocalError(`Enter the API token that goes with ${user}.`);
          return null;
        }
        if (val) {
          if (val === '__KEEP_SECRET__') {
            finalEnv[v.name] = val;
          } else if (v.userLabel && user) {
            finalEnv[v.name] = encodeBasicCredentials(user, val);
          } else if (v.prefix && !val.startsWith(v.prefix)) {
            finalEnv[v.name] = `${v.prefix}${val}`;
          } else {
            finalEnv[v.name] = val;
          }
        }
      }
    } else {
      for (const line of rawEnvText.split('\n')) {
        const idx = line.indexOf('=');
        if (idx > 0) {
          const k = line.slice(0, idx).trim();
          const v = line.slice(idx + 1).trim();
          if (k && v) finalEnv[k] = v;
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

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildPayload();
    if (!payload) return;
    if (selectedKey === '__custom__') {
      if (!/^[a-z0-9]{1,24}$/.test(payload.id)) {
        setLocalError('Connector ID must be 1–24 lowercase letters or digits.');
        return;
      }
      if (entries.namedPresets.some((p) => p.id === payload.id)) {
        setLocalError(`'${payload.id}' is reserved for a built-in preset. Choose a different ID.`);
        return;
      }
      if (savedConnectors.some((c) => c.id === payload.id)) {
        setLocalError(`Connector '${payload.id}' already exists. Select it from the list to edit or choose a different ID.`);
        return;
      }
      setLocalError(null);
      onSave({ ...payload, create: true });
      return;
    }
    setLocalError(null);
    onSave({ ...payload, create: false });
  };

  return (
    <div
      className="fw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Connectors"
      onClick={onClose}
    >
      <div
        className="fw-modal"
        style={{ width: 'min(820px, 100%)', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            <PlugIcon size={15} />
            <span>Connectors</span>
          </div>
          <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        <div
          className="fw-modal-body"
          style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '16px', overflow: 'hidden', flex: 1 }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', overflowY: 'auto', paddingRight: '6px', borderRight: '1px solid var(--fw-border)' }}>
            {entries.namedPresets.map((p) => {
              const saved = savedConnectors.find((c) => c.id === p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`fw-menu-item ${selectedKey === p.id ? 'active' : ''}`}
                  style={{
                    justifyContent: 'space-between',
                    borderRadius: 'var(--fw-radius-sm)',
                    background: selectedKey === p.id ? 'var(--fw-bg-active)' : undefined,
                  }}
                  onClick={() => setSelectedKey(p.id)}
                >
                  <div style={{ textAlign: 'left', minWidth: 0 }}>
                    <div style={{ fontWeight: 500 }}>{p.name}</div>
                    <div className="fw-small fw-muted" style={{ fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.summary}
                    </div>
                  </div>
                  {saved && (
                    <span className="fw-small fw-muted">
                      {saved.enabled ? 'On' : 'Off'}
                    </span>
                  )}
                </button>
              );
            })}

            {entries.customSaved.length > 0 && <div className="fw-menu-sep" />}

            {entries.customSaved.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`fw-menu-item ${selectedKey === c.id ? 'active' : ''}`}
                style={{
                  justifyContent: 'space-between',
                  borderRadius: 'var(--fw-radius-sm)',
                  background: selectedKey === c.id ? 'var(--fw-bg-active)' : undefined,
                }}
                onClick={() => setSelectedKey(c.id)}
              >
                <span style={{ fontWeight: 500 }}>{c.name}</span>
                <span className="fw-small fw-muted">
                  {c.enabled ? 'On' : 'Off'}
                </span>
              </button>
            ))}

            <div className="fw-menu-sep" />
            <button
              type="button"
              className="fw-menu-item"
              style={{
                borderRadius: 'var(--fw-radius-sm)',
                background: selectedKey === '__custom__' ? 'var(--fw-bg-active)' : undefined,
              }}
              onClick={() => setSelectedKey('__custom__')}
            >
              <PlusIcon size={13} />
              <span>Custom MCP server</span>
            </button>
          </div>

          <form
            style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto' }}
            onSubmit={handleSave}
          >
            {selectedPreset?.hint && (
              <div className="fw-card fw-small fw-muted" style={{ whiteSpace: 'pre-line' }}>
                {selectedPreset.hint}
              </div>
            )}

            {(selectedKey === '__custom__' || !entries.namedPresets.some((p) => p.id === selectedKey)) && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <label className="fw-field">
                  <span className="fw-small fw-muted">Connector ID (lowercase letters/digits)</span>
                  <input
                    type="text"
                    className="fw-input"
                    value={id}
                    disabled={Boolean(existingSaved)}
                    onChange={(e) => {
                      setId(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="datadog"
                    required
                  />
                </label>
                <label className="fw-field">
                  <span className="fw-small fw-muted">Display name</span>
                  <input
                    type="text"
                    className="fw-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Datadog"
                    required
                  />
                </label>
              </div>
            )}

            <label className="fw-field">
              <span className="fw-small fw-muted">Command (stdio) or Remote MCP URL (https://)</span>
              <input
                type="text"
                className="fw-input fw-mono"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="uvx mcp-grafana or https://..."
                required
              />
            </label>

            {selectedPreset && selectedPreset.id !== '' ? (
              selectedPreset.environment.map((v) => {
                const rawVal = envMap[v.name] ?? '';
                const isKeptSecret = rawVal === '__KEEP_SECRET__';
                return (
                  <React.Fragment key={v.name}>
                    {v.userLabel && (
                      <label className="fw-field">
                        <span className="fw-small fw-muted">{v.userLabel}</span>
                        <input
                          type="text"
                          className="fw-input"
                          value={userMap[v.name] ?? ''}
                          onChange={(e) => {
                            setUserMap((prev) => ({ ...prev, [v.name]: e.target.value }));
                            setLocalError(null);
                          }}
                          placeholder={v.userLabel}
                        />
                      </label>
                    )}
                    <label className="fw-field">
                      <span className="fw-small fw-muted">
                        {v.label} {isKeptSecret ? '(saved — leave blank to keep)' : ''}
                      </span>
                      <input
                        type={v.secret ? 'password' : 'text'}
                        className="fw-input fw-mono"
                        value={isKeptSecret ? '' : rawVal}
                        onChange={(e) =>
                          setEnvMap((prev) => ({
                            ...prev,
                            [v.name]: e.target.value || (existingSaved?.secretKeys.includes(v.name) ? '__KEEP_SECRET__' : ''),
                          }))
                        }
                        placeholder={isKeptSecret ? 'Saved' : v.placeholder}
                      />
                    </label>
                  </React.Fragment>
                );
              })
            ) : (
              <label className="fw-field">
                <span className="fw-small fw-muted">Environment variables / HTTP headers (KEY=VALUE, one per line)</span>
                <textarea
                  className="fw-input fw-mono"
                  rows={4}
                  value={rawEnvText}
                  onChange={(e) => setRawEnvText(e.target.value)}
                  placeholder="Authorization=Bearer ..."
                />
              </label>
            )}

            <label className="fw-field" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              <span className="fw-small">Enable this connector in Agent mode</span>
            </label>

            {testResult && (
              <div
                className={`fw-banner ${testResult.ok ? 'fw-banner-info' : 'fw-banner-error'}`}
                style={{ borderRadius: 'var(--fw-radius-sm)', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}
              >
                {testResult.ok ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <CheckIcon size={13} />
                      <strong>Connected — {testResult.tools?.length ?? 0} tool(s) discovered</strong>
                    </div>
                    {(testResult.tools ?? []).slice(0, 6).map((t) => (
                      <div key={t.name} className="fw-small fw-mono">
                        {t.name} {t.readOnly ? '(read-only)' : '(write)'}
                      </div>
                    ))}
                  </>
                ) : (
                  <span>{testResult.error ?? 'Connection test failed'}</span>
                )}
              </div>
            )}

            {(localError || saveError) && (
              <div className="fw-banner fw-banner-error" style={{ borderRadius: 'var(--fw-radius-sm)' }}>
                <span>{localError || saveError}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: '8px' }}>
              <div>
                {existingSaved && (
                  <button
                    type="button"
                    className="fw-btn fw-btn-ghost fw-btn-sm"
                    onClick={() => onRemove(existingSaved.id)}
                  >
                    <TrashIcon size={12} />
                    <span>Remove</span>
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="fw-btn fw-btn-sm"
                  disabled={testing || !command.trim() || !id.trim()}
                  onClick={() => {
                    const payload = buildPayload();
                    if (payload) onTest(payload);
                  }}
                >
                  <span>{testing ? 'Testing...' : 'Test connection'}</span>
                </button>
                <button
                  type="submit"
                  className="fw-btn fw-btn-primary fw-btn-sm"
                  disabled={!command.trim() || !id.trim()}
                >
                  <span>Save</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
