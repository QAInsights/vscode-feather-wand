import React from 'react';
import type { ProviderLogoKey } from '../providerLogos';
import { providerLogoKey } from '../providerLogos';
import anthropicLogo from '../assets/logos/anthropic.svg';
import appleLogo from '../assets/logos/apple.svg';
import deepseekLogo from '../assets/logos/deepseek.svg';
import geminiLogo from '../assets/logos/gemini.svg';
import grokLogo from '../assets/logos/grok.svg';
import metaLogo from '../assets/logos/meta.svg';
import ollamaLogo from '../assets/logos/ollama.svg';
import openaiLogo from '../assets/logos/openai.svg';
import opencodeLogo from '../assets/logos/opencode.svg';
import openrouterLogo from '../assets/logos/openrouter.svg';
import { FeatherWandIcon } from './Icons';

const providerLogos: Record<Exclude<ProviderLogoKey, 'featherwand'>, string> = {
  anthropic: anthropicLogo,
  openai: openaiLogo,
  gemini: geminiLogo,
  deepseek: deepseekLogo,
  grok: grokLogo,
  meta: metaLogo,
  openrouter: openrouterLogo,
  opencode: opencodeLogo,
  ollama: ollamaLogo,
  apple: appleLogo,
};

interface ProviderLogoProps {
  provider: string | null | undefined;
  size?: number;
}

export const ProviderLogo: React.FC<ProviderLogoProps> = ({ provider, size = 14 }) => {
  const key = providerLogoKey(provider);
  if (!key) return null;
  if (key === 'featherwand') return <FeatherWandIcon size={size} />;

  return (
    <span
      className="fw-provider-logo"
      aria-hidden="true"
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: providerLogos[key] }}
    />
  );
};
