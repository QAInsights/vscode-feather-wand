import { describe, expect, it } from 'vitest';
import { allowedToolsPayload, connectorFieldLabel, initialAllowed } from '../src/webview/lib/connectorTools';

const tools = [{ name: 'write' }, { name: 'read' }, { name: 'search' }];

describe('connector tool selections', () => {
  it('initializes all tools when the saved value is null', () => {
    expect(initialAllowed(tools, null)).toEqual(new Set(['write', 'read', 'search']));
  });

  it('initializes only saved tool names when an allowlist exists', () => {
    expect(initialAllowed(tools, ['search', 'missing'])).toEqual(new Set(['search']));
  });

  it('sends null when every available tool is checked and none were previously restricted', () => {
    expect(allowedToolsPayload(tools, new Set(['read', 'search', 'write']), null)).toBeNull();
  });

  it('sends checked tool names in sorted order for a partial selection', () => {
    expect(allowedToolsPayload(tools, new Set(['write', 'search']), null)).toEqual(['search', 'write']);
  });

  it('sends an explicit full list when removing a saved restriction', () => {
    expect(allowedToolsPayload(tools, new Set(['read', 'search', 'write']), ['read']))
      .toEqual(['read', 'search', 'write']);
  });
});

describe('connectorFieldLabel', () => {
  it('uses user-friendly Grafana labels when the backend label mirrors the variable name', () => {
    expect(connectorFieldLabel({ name: 'GRAFANA_URL', label: 'GRAFANA_URL' })).toBe('Grafana address');
    expect(
      connectorFieldLabel({
        name: 'GRAFANA_SERVICE_ACCOUNT_TOKEN',
        label: 'GRAFANA_SERVICE_ACCOUNT_TOKEN',
      }),
    ).toBe('Service account token');
  });

  it('keeps a backend label that differs from the variable name', () => {
    expect(connectorFieldLabel({ name: 'GITHUB_TOKEN', label: 'Personal access token' }))
      .toBe('Personal access token');
  });
});
