import type { ConnectorPresetVariable } from '../../daemon/types';

const CONNECTOR_FIELD_LABELS: Record<string, string> = {
  GRAFANA_URL: 'Grafana address',
  GRAFANA_SERVICE_ACCOUNT_TOKEN: 'Service account token',
};

export function initialAllowed(
  tools: readonly { name: string }[],
  allowedTools: readonly string[] | null,
): Set<string> {
  const names = tools.map((tool) => tool.name);
  if (allowedTools === null) {
    return new Set(names);
  }
  const allowed = new Set(allowedTools);
  return new Set(names.filter((name) => allowed.has(name)));
}

export function allowedToolsPayload(
  tools: readonly { name: string }[],
  checked: ReadonlySet<string>,
  savedAllowed: readonly string[] | null,
): string[] | null {
  const available = new Set(tools.map((tool) => tool.name));
  const selected = [...available].filter((name) => checked.has(name)).sort();
  if (selected.length === available.size && savedAllowed === null) {
    return null;
  }
  return selected;
}

export function connectorFieldLabel(
  variable: Pick<ConnectorPresetVariable, 'name' | 'label'>,
): string {
  const label = variable.label.trim();
  if (label && label !== variable.name) {
    return label;
  }
  return CONNECTOR_FIELD_LABELS[variable.name] ?? sentenceCase(variable.name);
}

function sentenceCase(value: string): string {
  const normalized = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return normalized ? normalized[0].toUpperCase() + normalized.slice(1) : '';
}
