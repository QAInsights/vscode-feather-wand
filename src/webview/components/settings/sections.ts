export type SettingsSection =
  | 'general'
  | 'providers'
  | 'connectors'
  | 'prompts'
  | 'quickReplies'
  | 'spending'
  | 'jmeter';

export const SETTINGS_SECTIONS: Array<{
  id: SettingsSection;
  label: string;
  needsRuntime: boolean;
}> = [
  { id: 'general', label: 'General', needsRuntime: true },
  { id: 'providers', label: 'AI providers', needsRuntime: false },
  { id: 'connectors', label: 'Connectors', needsRuntime: true },
  { id: 'prompts', label: 'Prompts', needsRuntime: true },
  { id: 'quickReplies', label: 'Quick replies', needsRuntime: true },
  { id: 'spending', label: 'Spending', needsRuntime: true },
  { id: 'jmeter', label: 'JMeter', needsRuntime: false },
];

export function shouldEscapeLeaveSettings(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return true;
  const candidate = target as { tagName?: unknown; value?: unknown };
  const tagName = typeof candidate.tagName === 'string' ? candidate.tagName.toUpperCase() : '';
  const hasValue = typeof candidate.value === 'string' && candidate.value.length > 0;
  return !(['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName) && hasValue);
}
