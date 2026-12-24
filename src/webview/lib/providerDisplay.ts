import type { ModelInfo, ProviderInfo } from '../../daemon/types';

interface ProviderTestSummary {
  providerId: string;
  result: { ok: boolean; outcome: string };
}

export function providerState(
  provider: Pick<ProviderInfo, 'id' | 'configured'>,
  lastTest: ProviderTestSummary | null,
): string | null {
  if (provider.id === 'FREE') {
    return provider.configured ? 'On' : 'Off';
  }
  if (provider.id === 'OLLAMA') {
    return lastTest?.providerId === 'OLLAMA' && lastTest.result.ok && lastTest.result.outcome !== 'SAVED'
      ? 'Running'
      : null;
  }
  return provider.configured ? 'Saved' : null;
}

export function formatContext(tokens: number): string {
  if (tokens <= 0) return '';
  if (tokens >= 1_000_000) {
    const millions = Number((tokens / 1_000_000).toFixed(1));
    return `${millions}M`;
  }
  return `${Math.round(tokens / 1000)}k`;
}

export function formatModelPrice(model: Pick<ModelInfo, 'id' | 'costIn' | 'costOut'>): string {
  if (model.id.startsWith('free:')) return 'Free';
  if (model.costIn === 0 && model.costOut === 0) {
    return model.id.startsWith('ollama:') ? 'Local' : '';
  }

  const formatCost = (cost: number) => (Number.isInteger(cost) ? String(cost) : cost.toFixed(2));
  return `$${formatCost(model.costIn)} / $${formatCost(model.costOut)}`;
}
