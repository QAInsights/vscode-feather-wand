export type ProviderLogoKey =
  | 'featherwand'
  | 'anthropic'
  | 'openai'
  | 'gemini'
  | 'deepseek'
  | 'grok'
  | 'meta'
  | 'openrouter'
  | 'opencode'
  | 'ollama'
  | 'apple';

export function providerLogoKey(provider: string | null | undefined): ProviderLogoKey | null {
  const normalized = provider?.toLowerCase().replace(/_/g, '-');

  switch (normalized) {
    case 'free':
      return 'featherwand';
    case 'anthropic':
    case 'claude-code':
      return 'anthropic';
    case 'openai':
    case 'codex':
      return 'openai';
    case 'google':
    case 'gemini':
      return 'gemini';
    case 'deepseek':
      return 'deepseek';
    case 'grok':
      return 'grok';
    case 'meta':
    case 'meta-muse':
      return 'meta';
    case 'openrouter':
      return 'openrouter';
    case 'opencode':
      return 'opencode';
    case 'ollama':
      return 'ollama';
    case 'apple':
    case 'apple-on-device':
      return 'apple';
    default:
      return null;
  }
}
